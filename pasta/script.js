// ─────────────────────────────────────────────────────────────────────────
// EATEN LIST — the pasta numbers Tugdual has already eaten.
// Edit this one short list to update what shows in colour vs. grayed out.
// (Numbers correspond to the "number" field of each pasta.)
const EATEN = [
    "5", "10", "13", "27", "44", "49", "54", "56", "59", "65",
    "83", "88", "90", "93", "98", "217", "265", "280", "292", "296",
    // discovered extras (no classic pack number, keyed by slug)
    "297", "piccolini", "gran-ruote", "trigatelli", "amore"
];
const eatenSet = new Set(EATEN.map(String));

// PASTA META — optional tasting notes + rating per pasta number.
// Add entries as you eat them, e.g.  "0": { rating: 4, description: "..." }
// rating is 0–5; description is free text. Missing fields show a placeholder.
const PASTA_META = {
    // "0": { rating: 4, description: "Thin, cooks in a flash — great in broth." },
};
// ─────────────────────────────────────────────────────────────────────────

// Define global variables for the map, vector source, and pasta-country mapping
let map, vectorSource, vectorLayer;
var pastaCountries = {};
let geoJsonFeatures = [];

// Gallery state
let allPasta = [];
let currentIndex = 0;

// Country filter state. Codes match the keys of each pasta's "links" and the map's feature ids.
const COUNTRY_NAMES = {
    AUS: 'Australia', BEL: 'Belgium', BRA: 'Brazil', CAN: 'Canada', CHE: 'Switzerland',
    CZE: 'Czech Republic', DEU: 'Germany', DNK: 'Denmark', ESP: 'Spain', FRA: 'France',
    GRC: 'Greece', HRV: 'Croatia', HUN: 'Hungary', ISR: 'Israel', ITA: 'Italy',
    KOR: 'South Korea', MEX: 'Mexico', NLD: 'Netherlands', POL: 'Poland', PRI: 'Puerto Rico',
    PRT: 'Portugal', ROU: 'Romania', SGP: 'Singapore', SVN: 'Slovenia', SWE: 'Sweden',
    TUR: 'Turkey', USA: 'United States',
};
let selectedCountry = null;
let visibleIndices = [];

// Initialize the map and layers
function initMapAndList() {
    // Define the raster layer
    const rasterLayer = new ol.layer.Tile({
        source: new ol.source.OSM(),
    });

    // Initialize the vector source without URL, to be set dynamically
    vectorSource = new ol.source.Vector({
        format: new ol.format.GeoJSON(),
        // The URL will be set based on pasta selection
    });

    // Initialize the vector layer with the source
    vectorLayer = new ol.layer.Vector({
        source: vectorSource,
        // Define default style for vector layer
        style: defaultStyle,
    });

    // Create the map
    map = new ol.Map({
        target: 'map',
        layers: [rasterLayer, vectorLayer],
        view: new ol.View({
            center: ol.proj.fromLonLat([12, 42]), // Center around Italy for example
            zoom: 3,
        }),
    });

    fetch('https://raw.githubusercontent.com/openlayers/ol3/6838fdd4c94fe80f1a3c98ca92f84cf1454e232a/examples/data/geojson/countries.geojson') // Adjust the path to your GeoJSON file
        .then((response) => response.json())
        .then((data) => {
            // Read and store the features
            geoJsonFeatures = new ol.format.GeoJSON().readFeatures(data, {
                featureProjection: 'EPSG:3857',
            });

            // Add the features to the source
            vectorSource.addFeatures(geoJsonFeatures);

            // The pasta data may have arrived first, so colour the map now
            if (allPasta.length) refreshMapColours();
        })
        .catch(error => console.error('Error fetching GeoJSON data:', error));


    fetch('./pasta_data.json')
        .then(response => response.json())
        .then(pastaData => {
            loadPasta(pastaData);
        })
        .catch(error => {
            console.error('Error fetching pasta data:', error);
        });
}


function countryName(code) {
    return COUNTRY_NAMES[code] || code;
}

function pastasIn(code) {
    return allPasta.filter(pasta => code in pasta.links);
}

function isEaten(pasta) {
    return eatenSet.has(String(pasta.number));
}

// Some discovered pastas have no classic pack number (keyed by a slug instead).
function hasNumber(pasta) {
    return /^\d+$/.test(String(pasta.number));
}

// Short label for the small number shown behind a thumbnail.
function thumbLabel(pasta) {
    return hasNumber(pasta)
        ? pasta.number
        : pasta.name.replace(/[^A-Za-z]/g, '').slice(0, 3);
}

// Swap a broken image out for a numbered placeholder tile.
function markImageFailed(img) {
    img.classList.add('failed');
}

function loadPasta(pastaData) {
    allPasta = pastaData;

    pastaData.forEach(pasta => {
        pastaCountries[pasta.name] = Object.keys(pasta.links);
    });

    // Build the filmstrip of thumbnails
    const filmstrip = document.getElementById('filmstrip');
    filmstrip.innerHTML = '';

    pastaData.forEach((pasta, index) => {
        const thumb = document.createElement('button');
        thumb.className = 'thumb' + (isEaten(pasta) ? ' eaten' : ' not-eaten');
        thumb.dataset.index = index;
        thumb.title = hasNumber(pasta) ? `${pasta.name} (No. ${pasta.number})` : pasta.name;
        thumb.setAttribute('aria-label', thumb.title);

        const num = document.createElement('span');
        num.className = 'thumb-num';
        num.textContent = thumbLabel(pasta);

        const img = document.createElement('img');
        img.src = pasta.image;
        img.alt = pasta.name;
        img.loading = 'lazy';
        img.onerror = () => markImageFailed(img);

        thumb.appendChild(num);
        thumb.appendChild(img);
        thumb.addEventListener('click', () => selectIndex(index));
        filmstrip.appendChild(thumb);
    });

    const empty = document.createElement('p');
    empty.className = 'filmstrip-empty';
    empty.id = 'filmstripEmpty';
    empty.hidden = true;
    filmstrip.appendChild(empty);

    setupCountryFilter();
    visibleIndices = pastaData.map((_, index) => index);

    // Eaten progress (how many of the gallery's pastas have been eaten)
    updateEatenProgress();

    // Wire up navigation
    document.getElementById('prevPasta').addEventListener('click', () => cycle(-1));
    document.getElementById('nextPasta').addEventListener('click', () => cycle(1));
    document.addEventListener('keydown', (e) => {
        // Arrow keys inside the country dropdown must change the country, not the pasta
        if (e.target.matches('select, input')) return;
        if (e.key === 'ArrowLeft') cycle(-1);
        if (e.key === 'ArrowRight') cycle(1);
    });

    // Select the first item programmatically
    selectIndex(0);
}

function setupCountryFilter() {
    const select = document.getElementById('countrySelect');
    const codes = [...new Set(allPasta.flatMap(pasta => Object.keys(pasta.links)))];
    codes.sort((a, b) => countryName(a).localeCompare(countryName(b)));
    codes.forEach(code => {
        const option = document.createElement('option');
        option.value = code;
        const left = pastasIn(code).filter(pasta => !isEaten(pasta)).length;
        option.textContent = `${countryName(code)} (${left} to taste)`;
        select.appendChild(option);
    });

    select.addEventListener('change', () => setCountry(select.value || null));
    document.getElementById('untastedOnly').addEventListener('change', applyCountryFilter);

    // Click a country to select it, click it again to clear. singleclick so that
    // double-click zooming doesn't select and immediately clear the country.
    map.on('singleclick', (e) => {
        const code = countryWithPastaAt(e.pixel);
        if (code) setCountry(code === selectedCountry ? null : code);
    });

    map.on('pointermove', (e) => {
        if (e.dragging) return;
        const code = countryWithPastaAt(e.pixel);
        const target = map.getTargetElement();
        target.style.cursor = code ? 'pointer' : '';
        target.title = code ? countryName(code) : '';
    });
}

// The country code under a map pixel, or null if there's no pasta listed for it.
function countryWithPastaAt(pixel) {
    const feature = map.forEachFeatureAtPixel(pixel, f => f);
    const code = feature && feature.getId();
    return code && pastasIn(code).length ? code : null;
}

function setCountry(code) {
    selectedCountry = code;
    document.getElementById('countrySelect').value = code || '';
    applyCountryFilter();
}

// Show only the current country's pastas in the filmstrip.
function applyCountryFilter() {
    const untastedOnly = document.getElementById('untastedOnly').checked;

    visibleIndices = [];
    allPasta.forEach((pasta, index) => {
        const matches = !selectedCountry || (
            selectedCountry in pasta.links && !(untastedOnly && isEaten(pasta))
        );
        if (matches) visibleIndices.push(index);
        document.querySelector(`.thumb[data-index="${index}"]`).hidden = !matches;
    });

    const hint = document.getElementById('countryHint');
    if (selectedCountry) {
        const inCountry = pastasIn(selectedCountry);
        const tasted = inCountry.filter(isEaten).length;
        hint.textContent = `${inCountry.length} pastas: ${tasted} tasted, ${inCountry.length - tasted} to go.`;
    } else {
        hint.textContent = 'Pick one here or click it on the map.';
    }
    document.getElementById('untastedToggle').hidden = !selectedCountry;

    const empty = document.getElementById('filmstripEmpty');
    empty.hidden = visibleIndices.length > 0;
    if (selectedCountry) {
        empty.textContent = `Everything sold in ${countryName(selectedCountry)} has been tasted 🤌`;
    }

    if (visibleIndices.includes(currentIndex)) {
        selectIndex(currentIndex);
    } else if (visibleIndices.length) {
        selectIndex(visibleIndices[0]);
    } else {
        refreshMapColours();
    }
}

function updateEatenProgress() {
    const total = allPasta.length;
    const eaten = allPasta.filter(isEaten).length;
    const pct = total ? Math.round((eaten / total) * 100) : 0;
    document.getElementById('eatenCount').textContent = `${eaten} / ${total} · ${pct}%`;
    document.getElementById('eatenFill').style.width = pct + '%';
}

function cycle(delta) {
    const count = visibleIndices.length;
    if (!count) return;
    const position = visibleIndices.indexOf(currentIndex);
    selectIndex(visibleIndices[(position + delta + count) % count]);
}

function selectIndex(index) {
    if (index < 0 || index >= allPasta.length) return;
    currentIndex = index;
    const pasta = allPasta[index];

    // Highlight the active thumbnail and scroll it into view
    const thumbs = document.querySelectorAll('.thumb');
    thumbs.forEach(t => t.classList.remove('active'));
    const activeThumb = thumbs[index];
    if (activeThumb) {
        activeThumb.classList.add('active');
        centerInFilmstrip(activeThumb);
    }

    // Update the stage (large selected pasta)
    const stageImg = document.querySelector('.current-pasta');
    const stageFallback = document.getElementById('stageFallback');
    stageImg.classList.remove('failed');
    stageFallback.textContent = thumbLabel(pasta);
    stageImg.alt = `Image of ${pasta.name}`;
    stageImg.onerror = () => markImageFailed(stageImg);
    stageImg.src = pasta.image;

    document.getElementById('pastaName').textContent = pasta.name;
    document.getElementById('pastaNumberDisplay').textContent =
        hasNumber(pasta) ? `No. ${pasta.number}` : 'Special / no number';

    const eaten = isEaten(pasta);
    const eatenLine = document.getElementById('eatenLine');
    eatenLine.textContent = eaten ? '✓ Eaten' : 'Not yet eaten';
    eatenLine.className = 'eaten-line ' + (eaten ? 'is-eaten' : 'is-uneaten');

    // Optional tasting notes + rating
    const meta = PASTA_META[String(pasta.number)] || {};

    const ratingEl = document.getElementById('pastaRating');
    if (typeof meta.rating === 'number') {
        const full = Math.round(meta.rating);
        ratingEl.textContent = '★'.repeat(full) + '☆'.repeat(Math.max(0, 5 - full));
        ratingEl.classList.remove('empty');
    } else {
        ratingEl.textContent = 'Not rated yet';
        ratingEl.classList.add('empty');
    }

    const descEl = document.getElementById('pastaDescription');
    if (meta.description) {
        descEl.textContent = meta.description;
        descEl.classList.remove('empty');
    } else {
        descEl.textContent = 'No tasting notes yet.';
        descEl.classList.add('empty');
    }

    // Highlight the countries on the map where this pasta is available
    refreshMapColours();
}

// Scrolls the filmstrip only: moving the whole page would pull the map away mid-click.
function centerInFilmstrip(thumb) {
    const strip = document.getElementById('filmstrip');
    const stripBox = strip.getBoundingClientRect();
    const thumbBox = thumb.getBoundingClientRect();
    strip.scrollTo({
        left: strip.scrollLeft + thumbBox.left - stripBox.left - (stripBox.width - thumbBox.width) / 2,
        behavior: 'smooth',
    });
}


// function highlightCountries(pastaName) {
//     const countries = pastaCountries[pastaName] || [];
//     vectorSource.clear(); // Clear existing features
//     loadGeoJson(countries); // Load and style GeoJSON based on selected pasta
// }

// Define the highlight style
const highlightStyle = new ol.style.Style({
    fill: new ol.style.Fill({
        color: 'rgba(178, 10, 48, 0.6)', // Bright yellow
    }),
    stroke: new ol.style.Stroke({
        color: 'rgba(13, 38, 79, 0.6)', // Dark blue border
        width: 1,
    }),
});

// The country picked in the filter
const selectedCountryStyle = new ol.style.Style({
    fill: new ol.style.Fill({
        color: 'rgba(13, 38, 79, 0.6)',
    }),
    stroke: new ol.style.Stroke({
        color: 'rgba(13, 38, 79, 1)',
        width: 2,
    }),
});

// Define the default style
const defaultStyle = new ol.style.Style({
    fill: new ol.style.Fill({
        color: 'rgba(200, 200, 200, 0.0)', // Light gray
    }),
    stroke: new ol.style.Stroke({
        color: 'rgba(200, 200, 200, 0.0)', // Black border
        width: 1,
    }),
});

// // Function to highlight countries based on pasta selection
// function highlightCountries(pasta) {
//     const countries = pastaCountries[pasta] || [];
//     vectorSource.clear(); // Clear existing features
//     loadGeoJson(countries); // Load and style GeoJSON based on selected pasta
// }

function refreshMapColours() {
    const countriesToHighlight = pastaCountries[allPasta[currentIndex].name] || [];

    // The filter's country stands out from the countries selling the current pasta
    geoJsonFeatures.forEach((feature) => {
        const countryId = feature.getId();
        if (countryId === selectedCountry) {
            feature.setStyle(selectedCountryStyle);
        } else {
            feature.setStyle(countriesToHighlight.includes(countryId) ? highlightStyle : defaultStyle);
        }
    });
}

// Initialize the map on load
// window.onload = ;

document.addEventListener("DOMContentLoaded", () => {
    initMapAndList();
    const statElements = document.querySelectorAll(".stat h2");

    statElements.forEach((element) => {
        const targetNumber = parseInt(element.textContent, 10);
        const duration = 2000; // Duration of the animation in milliseconds
        const stepTime = 10; // Time between each step in milliseconds
        let currentNumber = 0;

        const stepIncrement = targetNumber / (duration / stepTime);

        const interval = setInterval(() => {
            currentNumber += stepIncrement;
            if (currentNumber > targetNumber) {
                currentNumber = targetNumber; // Ensure it doesn't go over the target
                clearInterval(interval); // Stop the interval
            }
            element.textContent = Math.floor(currentNumber).toLocaleString(); // Update the text
        }, stepTime);
    });
});
