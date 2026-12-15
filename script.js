const API_ENDPOINT = "https://data.cityofnewyork.us/resource/erm2-nwe9.json";
// Official NYC Department of City Planning borough boundaries (version 26c), served from
// this site, unmodified. See data/README.md for the source, checksum and update steps.
// Complaint figures are still requested live from NYC Open Data (API_ENDPOINT).
const BOROUGH_GEOJSON_URL = "data/borough-boundaries.geojson";
const today = new Date();
const CURRENT_YEAR = today.getFullYear();

// Reporting methodology (unchanged): calendar year to date, using the visitor's date.
const START_DATE = `${CURRENT_YEAR}-01-01T00:00:00.000`;

const END_DATE =
  `${CURRENT_YEAR}-` +
  `${String(today.getMonth() + 1).padStart(2, "0")}-` +
  `${String(today.getDate()).padStart(2, "0")}T23:59:59.999`;

const REPORTING_PERIOD_TEXT =
  `January 1, ${CURRENT_YEAR} through ${today.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  })}`;

const boroughOrder = [
  "BRONX",
  "BROOKLYN",
  "MANHATTAN",
  "QUEENS",
  "STATEN ISLAND"
];

// Values of descriptor_2 for complaint_type 'HEAT/HOT WATER' (audit P2-1).
const DESCRIPTOR_CATEGORIES = [
  { value: "NO HEAT", label: "Heat Only", alwaysShow: true },
  { value: "NO HOT WATER", label: "Hot Water Only", alwaysShow: true },
  { value: "NO HEAT AND NO HOT WATER", label: "No Heat & No Hot Water", alwaysShow: true },
  { value: "HEAT ON IN SUMMER", label: "Heat On in Summer", alwaysShow: false }
];
const UNRECORDED_CATEGORY_LABEL = "Category not recorded";

const COMPLAINT_FILTERS = {
  heat: "NO HEAT",
  "hot-water": "NO HOT WATER",
  both: "NO HEAT AND NO HOT WATER"
};

const complaintLabels = {
  all: "heat and hot water",
  heat: "heat-only",
  "hot-water": "hot-water-only",
  both: "no heat and no hot water"
};

const statusMessage = document.getElementById("status");
const errorMessage = document.getElementById("error-message");
const statusCard = statusMessage.closest(".status-card");
const dateRange = document.getElementById("date-range");
const dataThrough = document.getElementById("data-through");
const lastRefreshed = document.getElementById("last-refreshed");
const appliedSelection = document.getElementById("applied-selection");
const populationNote = document.getElementById("population-note");
const refreshButton = document.getElementById("refresh-button");
const downloadCsvButton = document.getElementById("download-csv");
const copyLinkButton = document.getElementById("copy-link");
const insightText = document.querySelector(".insight");
const mapContainer = document.getElementById("borough-map");
const mapTitle = document.getElementById("map-title");
const mapSubtitle = document.getElementById("map-subtitle");
const chartTitle = document.getElementById("chart-title");
const chartCanvas = document.getElementById("complaints-chart");
const chartMessage = document.getElementById("chart-message");
const mapCard = mapContainer.closest(".map-card");
const insightCard = insightText.closest(".insight-card");
const unappliedNote = document.getElementById("unapplied-note");
const chartCard = chartCanvas.closest(".chart-card");
const boroughSelect = document.getElementById("borough-select");
const zipCodeInput = document.getElementById("zip-code");
const zipError = document.getElementById("zip-error");
const complaintFilter = document.getElementById("complaint-filter");
const applyFiltersButton = document.getElementById("apply-filters");
const filterForm = document.getElementById("filter-form");
const boroughTableBody = document.querySelector("#borough-data-table tbody");
const boroughTableCaption = document.getElementById("borough-table-caption");
const zipTableBody = document.querySelector("#zip-data-table tbody");
const zipTableCaption = document.getElementById("zip-table-caption");

// Complaint-data requests give up after this long, so a stalled NYC Open Data request ends
// in a clear error with Refresh Live Data available instead of an endless "Loading…".
const DATA_TIMEOUT_MS =
  Number(window.NYC311_CONFIG && window.NYC311_CONFIG.dataTimeoutMs) > 0 ?
    Number(window.NYC311_CONFIG.dataTimeoutMs) :
    60000;

// The borough map is optional: if its download stalls, the page gives up after this long,
// shows a fallback with a Retry button, and everything else keeps working.
// NYC311_CONFIG.mapTimeoutMs exists only so automated tests can use a short timeout.
const MAP_TIMEOUT_MS =
  Number(window.NYC311_CONFIG && window.NYC311_CONFIG.mapTimeoutMs) > 0 ?
    Number(window.NYC311_CONFIG.mapTimeoutMs) :
    60000;

let complaintsChart = null;
let boroughGeoPromise = null;
let latestRequestId = 0;
// The last successfully applied selection and its figures (for CSV export and share links).
let lastResult = null;
// Set when a shared link contained settings that could not be used.
let linkNotice = "";

function formatNumber(number) {
  return new Intl.NumberFormat("en-US").format(number);
}

function formatBoroughName(borough) {
  return borough
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Borough name as the subject of a sentence: "The Bronx", "Brooklyn", "Staten Island". */
function boroughSubject(borough) {
  return borough === "BRONX" ? "The Bronx" : formatBoroughName(borough);
}

/** Label for a borough value inside a ZIP breakdown ("Unspecified" is a dataset value). */
function boroughLabel(borough) {
  return borough.toUpperCase() === "UNSPECIFIED" ? "Borough unspecified" : formatBoroughName(borough);
}

const complaintSelectionLabels = {
  all: "All heat and hot water complaints",
  heat: "Heat-only complaints",
  "hot-water": "Hot-water-only complaints",
  both: "No heat and no hot water complaints"
};

/** Plain-language description of an applied filter selection. */
function describeSelection(selectedBorough, selectedZip, selectedComplaint) {
  const parts = [
    selectedZip ? `ZIP ${selectedZip}` : "",
    selectedBorough ? formatBoroughName(selectedBorough) : "All boroughs",
    complaintSelectionLabels[selectedComplaint] || complaintSelectionLabels.all
  ].filter(Boolean);
  return parts.join(" · ");
}

/* ------------------------------------------------------------------
   Shareable filter links and CSV export (audit P3-3)
   ------------------------------------------------------------------ */

/** Applies ?borough=&zip=&type= from a shared link; returns the names of settings ignored. */
function applyLinkParams() {
  const params = new URLSearchParams(window.location.search);
  const ignored = [];
  const borough = (params.get("borough") || "").toUpperCase();
  const zip = (params.get("zip") || "").trim();
  const type = params.get("type") || "";

  if (borough) {
    if (boroughOrder.includes(borough)) boroughSelect.value = borough;
    else ignored.push("borough");
  }
  if (zip) {
    if (/^\d{5}$/.test(zip)) zipCodeInput.value = zip;
    else ignored.push("ZIP code");
  }
  if (type) {
    if (type in complaintLabels) complaintFilter.value = type;
    else ignored.push("complaint type");
  }

  return ignored;
}

/** Address of this page with the given selection, e.g. ?zip=10463&type=heat. */
function shareableUrl(selectedBorough, selectedZip, selectedComplaint) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  if (selectedBorough) url.searchParams.set("borough", selectedBorough);
  if (selectedZip) url.searchParams.set("zip", selectedZip);
  if (selectedComplaint && selectedComplaint !== "all") url.searchParams.set("type", selectedComplaint);
  return url.toString();
}

function updateActionButtons(isBusy = false) {
  downloadCsvButton.disabled = isBusy || !lastResult || lastResult.rows.length === 0;
  copyLinkButton.disabled = isBusy || !lastResult;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV of the figures on screen, one row per figure, with the selection on every row. */
function buildCsv(result) {
  const header = [
    "view", "category", "complaints", "complaint_type", "borough_filter", "zip_filter",
    "period_start", "period_end", "latest_record_available", "retrieved_at", "source"
  ];
  const selection = [
    complaintSelectionLabels[result.complaint] || complaintSelectionLabels.all,
    result.borough ? formatBoroughName(result.borough) : "All boroughs",
    result.zip,
    START_DATE.slice(0, 10),
    END_DATE.slice(0, 10),
    result.latestRecord ? result.latestRecord.slice(0, 10) : "",
    result.retrievedAt,
    "NYC Open Data, 311 Service Requests from 2020 to Present (erm2-nwe9)"
  ];
  const lines = [header, ...result.rows.map((row) => [row.view, row.label, row.count, ...selection])];
  return lines.map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function csvFileName(result) {
  const scope = result.zip ? `zip-${result.zip}` :
    result.borough ? result.borough.toLowerCase().replace(/\s+/g, "-") : "all-boroughs";
  return `nyc311-heat-hot-water_${scope}_${result.complaint}_${END_DATE.slice(0, 10)}.csv`;
}

function downloadCsv() {
  if (!lastResult || lastResult.rows.length === 0) return;

  const fileName = csvFileName(lastResult);
  const blob = new Blob([buildCsv(lastResult)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  statusMessage.textContent = `Downloaded ${fileName}.`;
}

async function copyShareLink() {
  if (!lastResult) return;
  const link = shareableUrl(lastResult.borough, lastResult.zip, lastResult.complaint);

  try {
    await navigator.clipboard.writeText(link);
    statusMessage.textContent = "Link copied. It opens this page with the same filters.";
  } catch (error) {
    statusMessage.textContent = `Copy this link to share the same filters: ${link}`;
  }
}

/** Marks (or unmarks) the shown results as not matching the filter input. */
function setUnapplied(isUnapplied) {
  unappliedNote.hidden = !isUnapplied;
  [insightCard, mapCard, chartCard].forEach((card) => {
    if (isUnapplied) {
      card.dataset.unapplied = "true";
    } else {
      delete card.dataset.unapplied;
    }
  });
}

/** Formats a Socrata floating timestamp (NYC local time) as "November 30, 2026". */
function formatFloatingDate(timestamp) {
  const [year, month, day] = timestamp.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}

function soqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/* ------------------------------------------------------------------
   Queries. Every query shares one population so totals reconcile:
   HEAT/HOT WATER complaints, created in the requested period, with a borough.
   ------------------------------------------------------------------ */

function buildWhere(selectedBorough = "", selectedZip = "", selectedComplaint = "all") {
  const clauses = [
    "complaint_type = 'HEAT/HOT WATER'",
    `created_date BETWEEN '${START_DATE}' AND '${END_DATE}'`,
    "borough IS NOT NULL"
  ];

  if (selectedBorough) clauses.push(`borough = ${soqlString(selectedBorough)}`);
  if (selectedZip) clauses.push(`incident_zip = ${soqlString(selectedZip)}`);
  if (COMPLAINT_FILTERS[selectedComplaint]) {
    clauses.push(`descriptor_2 = ${soqlString(COMPLAINT_FILTERS[selectedComplaint])}`);
  }

  return clauses.join(" AND ");
}

function createQueryUrl(selectedBorough = "", selectedZip = "", selectedComplaint = "all") {
  const query = new URLSearchParams({
    "$select": "borough, count(*) AS complaint_count",
    "$where": buildWhere(selectedBorough, selectedZip, selectedComplaint),
    "$group": "borough",
    "$order": "complaint_count DESC"
  });

  return `${API_ENDPOINT}?${query.toString()}`;
}

/** Latest record NYC Open Data has published for the same selection (audit P1-4). */
function createLatestRecordUrl(selectedBorough = "", selectedZip = "", selectedComplaint = "all") {
  const query = new URLSearchParams({
    "$select": "max(created_date) AS latest_created_date",
    "$where": buildWhere(selectedBorough, selectedZip, selectedComplaint)
  });

  return `${API_ENDPOINT}?${query.toString()}`;
}

function createZipBreakdownUrl(selectedZip, selectedBorough = "") {
  const query = new URLSearchParams({
    "$select": "descriptor_2, count(*) AS complaint_count",
    "$where": buildWhere(selectedBorough, selectedZip, "all"),
    "$group": "descriptor_2"
  });

  return `${API_ENDPOINT}?${query.toString()}`;
}

class ApiError extends Error {
  constructor(status) {
    super(`NYC Open Data request failed with HTTP ${status}`);
    this.status = status;
  }
}

class NetworkError extends Error {}

class DataTimeoutError extends Error {}

/** Fetches JSON from NYC Open Data, giving up (and aborting) after DATA_TIMEOUT_MS. */
async function fetchJson(url) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    if (controller) controller.abort();
  }, DATA_TIMEOUT_MS);

  try {
    let response;

    try {
      response = await fetch(url, controller ? { signal: controller.signal } : {});
    } catch (error) {
      if (timedOut) throw new DataTimeoutError(`No response within ${DATA_TIMEOUT_MS} ms`);
      throw new NetworkError(error.message);
    }

    if (!response.ok) {
      throw new ApiError(response.status);
    }

    try {
      return await response.json();
    } catch (error) {
      if (timedOut) throw new DataTimeoutError(`No response within ${DATA_TIMEOUT_MS} ms`);
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Turns a failure into a message that names its actual cause (audit P2-2). */
function describeError(error) {
  if (error instanceof DataTimeoutError) {
    return `NYC Open Data did not respond within ${Math.round(DATA_TIMEOUT_MS / 1000)} seconds, so the complaint figures could not be loaded. Select Refresh Live Data to try again.`;
  }

  if (error instanceof NetworkError) {
    return "Could not reach NYC Open Data. Check your internet connection, then select Refresh Live Data.";
  }

  if (error instanceof ApiError) {
    if (error.status === 429) {
      return "NYC Open Data is limiting requests right now (HTTP 429). Wait a minute, then select Refresh Live Data.";
    }

    if (error.status >= 500) {
      return `NYC Open Data is temporarily unavailable (HTTP ${error.status}). Try Refresh Live Data in a few minutes.`;
    }

    return `NYC Open Data could not process this request (HTTP ${error.status}). Check the filters and try again.`;
  }

  return "An unexpected error stopped the live data from loading. Try Refresh Live Data.";
}

function validateZip(zip) {
  if (zip === "" || /^\d{5}$/.test(zip)) {
    return "";
  }

  return "Enter a 5-digit ZIP code using numbers only (for example, 10458).";
}

class MapTimeoutError extends Error {}

/**
 * Downloads the borough outlines once and shares the download between overlapping loads
 * (audit P2-7). The download is abandoned (aborted) after MAP_TIMEOUT_MS, and a failed or
 * timed-out download is forgotten so that Retry map or Refresh Live Data starts a new one.
 */
function getBoroughGeoData() {
  if (!boroughGeoPromise) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    let timer;

    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        if (controller) controller.abort();
        reject(new MapTimeoutError(`Borough map did not load within ${MAP_TIMEOUT_MS} ms`));
      }, MAP_TIMEOUT_MS);
    });

    const download = fetch(BOROUGH_GEOJSON_URL, controller ? { signal: controller.signal } : {})
      .then((response) => {
        if (!response.ok) throw new ApiError(response.status);
        return response.json();
      });

    boroughGeoPromise = Promise.race([download, timeout])
      .finally(() => clearTimeout(timer))
      .catch((error) => {
        boroughGeoPromise = null;
        throw error;
      });
  }

  return boroughGeoPromise;
}

/* ------------------------------------------------------------------
   Status, errors and loading state (audit P1-1, P1-2, P2-7, P2-8)
   ------------------------------------------------------------------ */

function setBusy(isBusy) {
  // The status card holds the live region, so it is never aria-busy (that would
  // silence announcements); only the regions whose figures are being replaced are.
  // The map card stays busy while its own (optional) download is still pending.
  statusCard.dataset.loading = String(isBusy);
  mapCard.setAttribute("aria-busy", String(isBusy || mapPending));
  chartCard.setAttribute("aria-busy", String(isBusy));
  applyFiltersButton.disabled = isBusy;
  refreshButton.disabled = isBusy;
  updateActionButtons(isBusy);
}

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
}

function clearError() {
  errorMessage.textContent = "";
  errorMessage.hidden = true;
}

function showZipError(message) {
  zipError.textContent = message;
  zipError.hidden = false;
  zipCodeInput.setAttribute("aria-invalid", "true");
}

function clearZipError() {
  zipError.textContent = "";
  zipError.hidden = true;
  zipCodeInput.removeAttribute("aria-invalid");
}

function fillTable(tbody, rows) {
  tbody.innerHTML = "";
  // Hide the table disclosure when there are no figures to list.
  tbody.closest("details").hidden = rows.length === 0;

  rows.forEach(({ label, count }) => {
    const row = document.createElement("tr");
    const name = document.createElement("td");
    const value = document.createElement("td");
    name.textContent = label;
    value.textContent = formatNumber(count);
    row.append(name, value);
    tbody.append(row);
  });
}

/** Removes every figure from an earlier load so nothing stale stays on screen. */
function clearResults(message) {
  mapContainer.innerHTML = "";
  const mapNote = document.createElement("p");
  mapNote.className = "map-message";
  mapNote.textContent = message;
  mapContainer.append(mapNote);

  if (complaintsChart) {
    complaintsChart.destroy();
    complaintsChart = null;
  }

  chartCanvas.style.display = "none";
  chartCanvas.setAttribute("aria-label", "No chart is shown for this selection.");
  chartMessage.textContent = message;
  chartMessage.hidden = false;
  populationNote.hidden = true;
  mapPending = false;
  mapCard.setAttribute("aria-busy", "false");
  fillTable(boroughTableBody, []);
  fillTable(zipTableBody, []);
}

function describeEmptySelection(selectedBorough, selectedZip, label) {
  if (selectedZip && selectedBorough) {
    return `No ${label} complaints were found for ZIP ${selectedZip} in ${formatBoroughName(selectedBorough)} during the requested period. ` +
      `ZIP ${selectedZip} may be in a different borough: set the borough filter to "Choose a borough" to search all boroughs.`;
  }

  if (selectedZip) {
    return `No ${label} complaints were found for ZIP ${selectedZip} during the requested period. Check that it is a New York City ZIP code.`;
  }

  if (selectedBorough) {
    return `No ${label} complaints were found for ${formatBoroughName(selectedBorough)} during the requested period.`;
  }

  return `No ${label} complaints were found for the requested period.`;
}

async function renderBoroughMap(chartData, geoDataPromise, selectedComplaintLabel = "heat and hot water") {
  try {
    const boroughGeoData = await geoDataPromise;
 mapContainer.innerHTML = "";
    const width = Math.max(mapContainer.clientWidth || 800, 320);
    const height = Math.max(380, Math.min(560, width * 0.62));

    // Accessible name lists every figure the map shows (audit P1-5).
    const mapDescription =
      `NYC borough map of ${selectedComplaintLabel} complaints. ` +
      chartData
        .map((item) => `${formatBoroughName(item.borough)}: ${formatNumber(item.count)}`)
        .join("; ") +
      ".";

    const svg = d3
      .select(mapContainer)
      .append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("width", "100%")
      .attr("role", "img")
      .attr("aria-label", mapDescription);

    const projection = d3
      .geoMercator()
      .fitExtent(
        [
          [25, 25],
          [width - 25, height - 25]
        ],
        boroughGeoData
      );

    const path = d3.geoPath(projection);

    const complaintCounts = Object.fromEntries(
      chartData.map((item) => [
        item.borough,
        Number(item.count) || 0
      ])
    );

    const boroughColors = {
      BRONX: "#e57a00",
      BROOKLYN: "#2474d8",
      MANHATTAN: "#63a944",
      QUEENS: "#7942c6",
      "STATEN ISLAND": "#d84343"
    };

    const selectedBorough = boroughSelect.value;

    const getBoroughName = (feature) =>
      (
        feature.properties.boroname ||
        feature.properties.BoroName ||
        ""
      ).toUpperCase();

    svg
      .selectAll("path")
      .data(boroughGeoData.features)
      .join("path")
      .attr("d", path)
      .attr("fill", (feature) => {
        const borough = getBoroughName(feature);
        return boroughColors[borough] || "#777";
      })
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 2)
      .attr("opacity", (feature) => {
        const borough = getBoroughName(feature);

        if (!selectedBorough) {
          return 1;
        }

        return borough === selectedBorough ? 1 : 0.28;
      });

    const labels = svg
      .selectAll(".borough-label")
      .data(boroughGeoData.features)
      .join("g")
      .attr("class", "borough-label")
      .attr("transform", (feature) => {
        const [x, y] = path.centroid(feature);
        return `translate(${x}, ${y})`;
      });

    labels
      .append("text")
      .attr("text-anchor", "middle")
      .attr("y", -5)
      .attr("font-size", 15)
      .attr("font-weight", 700)
      .attr("fill", "#ffffff")
      .attr("stroke", "#183044")
      .attr("stroke-width", 3)
      .attr("paint-order", "stroke")
.text((feature) => {
  const borough = getBoroughName(feature);
  return formatBoroughName(borough);
});


    labels
      .append("text")
      .attr("text-anchor", "middle")
      .attr("y", 16)
      .attr("font-size", 16)
      .attr("font-weight", 800)
      .attr("fill", "#ffffff")
      .attr("stroke", "#183044")
      .attr("stroke-width", 3)
      .attr("paint-order", "stroke")

.text((feature) => {
  const borough = getBoroughName(feature);

  if (selectedBorough && borough !== selectedBorough) {
    return "";
  }

  return formatNumber(complaintCounts[borough] || 0);
});
    if (boroughSelect.value) {
      mapTitle.textContent =
        `${formatBoroughName(boroughSelect.value)} Complaints`;
      mapSubtitle.textContent =
        "Selected borough complaint total.";
    } else {
      mapTitle.textContent =
        "NYC Heat & Hot Water Complaints";
      mapSubtitle.textContent =
        "Complaint totals by borough.";
    }
    return true;
  } catch (error) {
    console.error("Borough map could not be loaded:", error);

    mapContainer.innerHTML = "";
    const mapNote = document.createElement("p");
    // Light text on the black page background (audit P1-6).
    mapNote.className = "map-message";
    mapNote.textContent =
      "The NYC borough map could not be loaded right now. The borough totals are listed in the table below.";
    mapContainer.append(mapNote);
    return false;
  }
}

/* ------------------------------------------------------------------
   Borough map loading, independent of the complaint data (incident 2026-12-15)
   ------------------------------------------------------------------ */

let mapPending = false;
let mapToken = 0;
let lastMapRequest = null;

/** Shows a note in the map area; with `retry`, adds a Retry map button. */
function showMapNote(message, retry = false) {
  mapContainer.innerHTML = "";
  const note = document.createElement("p");
  note.className = "map-message";
  note.textContent = message;
  mapContainer.append(note);

  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "retry-map";
    button.className = "secondary-button";
    button.textContent = "Retry map";
    button.addEventListener("click", retryMap);
    mapContainer.append(button);
  }
}

/**
 * Loads and draws the map for a completed data load without holding up anything else.
 * Results that arrive after a newer load or retry has started are ignored.
 */
async function loadBoroughMap(requestId, chartData, selectedComplaintLabel, geoAttempt = null) {
  const token = ++mapToken;
  lastMapRequest = { requestId, chartData, selectedComplaintLabel };
  mapPending = true;
  mapCard.setAttribute("aria-busy", "true");

  if (!mapContainer.querySelector("svg")) {
    showMapNote("Loading the map…");
  }

  let boroughGeoData;
  try {
    // One download attempt per data load (started alongside the data); Retry map starts another.
    boroughGeoData = await (geoAttempt || getBoroughGeoData());
  } catch (error) {
    if (token !== mapToken || requestId !== latestRequestId) return;
    console.error("Borough map could not be loaded:", error);
    mapPending = false;
    mapCard.setAttribute("aria-busy", "false");
    showMapNote(
      error instanceof MapTimeoutError ?
        "The borough map is taking too long to load. The borough totals are listed in the table below." :
        "The NYC borough map could not be loaded right now. The borough totals are listed in the table below.",
      true
    );
    statusMessage.textContent =
      "Live data loaded. The borough map could not be loaded; the totals are in the table below the map.";
    return;
  }

  if (token !== mapToken || requestId !== latestRequestId) return;
  mapPending = false;
  mapCard.setAttribute("aria-busy", "false");
  await renderBoroughMap(chartData, Promise.resolve(boroughGeoData), selectedComplaintLabel);
}

function retryMap() {
  if (!lastMapRequest || lastMapRequest.requestId !== latestRequestId) return;
  statusMessage.textContent = "Retrying the borough map…";
  loadBoroughMap(lastMapRequest.requestId, lastMapRequest.chartData, lastMapRequest.selectedComplaintLabel)
    .then(() => {
      if (mapContainer.querySelector("svg")) statusMessage.textContent = "Borough map loaded.";
    });
}

function renderBoroughTable(chartData, selectedComplaintLabel) {
  boroughTableCaption.textContent =
    `${selectedComplaintLabel[0].toUpperCase()}${selectedComplaintLabel.slice(1)} complaints by borough, ${REPORTING_PERIOD_TEXT}`;
  fillTable(
    boroughTableBody,
    chartData.map((item) => ({ label: formatBoroughName(item.borough), count: item.count }))
  );
}

/** Remembers the applied selection's figures and puts the selection in the address bar. */
function recordResult(borough, zip, complaint, latestRecord, rows) {
  lastResult = { borough, zip, complaint, latestRecord, rows, retrievedAt: new Date().toISOString() };

  try {
    window.history.replaceState(null, "", shareableUrl(borough, zip, complaint));
  } catch (error) {
    // Some embedded or file:// contexts block history changes; sharing still works via Copy link.
  }
}

async function loadComplaintData() {
  const requestId = ++latestRequestId;
  const selectedBoroughForLoad = boroughSelect.value;
  const selectedZipForLoad = zipCodeInput.value.trim();
  const selectedComplaintForLoad = complaintFilter.value;
  const selectedComplaintLabel =
    complaintLabels[selectedComplaintForLoad] || "heat and hot water";

  clearError();

  // Validate before any request is sent (audit P2-2).
  const zipProblem = validateZip(selectedZipForLoad);
  if (zipProblem) {
    // The reason is given once, by the field's description (read when focus moves there).
    // The status line says what is on screen instead (final correction 3 and 4).
    showZipError(zipProblem);
    setUnapplied(true);
    statusMessage.textContent =
      `Filters were not applied. The figures shown are still for the last applied selection: ${appliedSelection.textContent}.`;
    zipCodeInput.focus();
    return;
  }
  clearZipError();
  setUnapplied(false);

  setBusy(true);
  statusMessage.textContent = "Loading live NYC 311 data...";
  insightText.textContent = "Loading live NYC 311 data…";
  dateRange.textContent = REPORTING_PERIOD_TEXT;
  dataThrough.textContent = "Loading…";

  if (selectedZipForLoad) {
    mapCard.style.display = "none";
    chartCard.style.display = "";
    chartTitle.textContent = `ZIP ${selectedZipForLoad} Complaint Breakdown`;
  } else {
    chartCard.style.display = "none";
    mapCard.style.display = "";
  }

  // Start the map outline download alongside the data request (audit P2-7). The data
  // never waits for it: the map is drawn separately once both are available.
  mapPending = false;
  const geoAttempt = selectedZipForLoad ? null : getBoroughGeoData();
  if (geoAttempt) geoAttempt.catch(() => {});

  try {
    const [apiData, latestRows, breakdownRows] = await Promise.all([
      fetchJson(createQueryUrl(selectedBoroughForLoad, selectedZipForLoad, selectedComplaintForLoad)),
      fetchJson(createLatestRecordUrl(selectedBoroughForLoad, selectedZipForLoad, selectedComplaintForLoad)),
      selectedZipForLoad && selectedComplaintForLoad === "all"
        ? fetchJson(createZipBreakdownUrl(selectedZipForLoad, selectedBoroughForLoad))
        : Promise.resolve(null)
    ]);

    // A newer request has started: discard this result (audit P2-8).
    if (requestId !== latestRequestId) return;

    const latestRecord = latestRows?.[0]?.latest_created_date || "";
    dataThrough.textContent = latestRecord ?
      formatFloatingDate(latestRecord) :
      "No records for this selection";
    lastRefreshed.textContent = new Date().toLocaleTimeString("en-US");
    appliedSelection.textContent = describeSelection(
      selectedBoroughForLoad,
      selectedZipForLoad,
      selectedComplaintForLoad
    );

    const complaintCounts = Object.fromEntries(
      boroughOrder.map((borough) => [borough, 0])
    );
    let selectionTotal = 0;
    let outsideBoroughs = 0;

    apiData.forEach((record) => {
      const borough = record.borough?.toUpperCase();
      const count = Number(record.complaint_count) || 0;
      selectionTotal += count;

      if (borough in complaintCounts) {
        complaintCounts[borough] = count;
      } else {
        // e.g. borough recorded as "Unspecified": counted in ZIP results, not in a borough.
        outsideBoroughs += count;
      }
    });

    if (selectionTotal === 0) {
      const emptyMessage = describeEmptySelection(
        selectedBoroughForLoad,
        selectedZipForLoad,
        selectedComplaintLabel
      );
      statusMessage.textContent = emptyMessage;
      insightText.textContent = "No complaint data is available for this selection.";
      recordResult(selectedBoroughForLoad, selectedZipForLoad, selectedComplaintForLoad, latestRecord, []);
      clearResults("No complaint figures to show for this selection.");
      return;
    }

    const chartData = selectedBoroughForLoad
      ? [
          {
            borough: selectedBoroughForLoad,
            count: complaintCounts[selectedBoroughForLoad]
          }
        ]
      : boroughOrder.map((borough) => ({
          borough,
          count: complaintCounts[borough]
        }));

    const highestBorough = [...chartData].sort(
      (first, second) => second.count - first.count
    )[0];

    // Say so when the dataset has not yet caught up with the requested period (audit P1-4).
    const freshnessNote =
      latestRecord && latestRecord.slice(0, 10) < END_DATE.slice(0, 10) ?
        ` The latest record NYC Open Data has published for this selection is from ${formatFloatingDate(latestRecord)}.` :
        "";

    if (selectedZipForLoad) {
      // ZIP totals include every borough the ZIP's complaints were recorded in (audit P1-3).
      const boroughsInZip = apiData
        .filter((record) => Number(record.complaint_count) > 0)
        .map((record) => `${boroughLabel(record.borough)}: ${formatNumber(Number(record.complaint_count))}`);
      const split = boroughsInZip.length > 1 ? ` (${boroughsInZip.join("; ")})` : "";

      insightText.textContent =
        `ZIP code ${selectedZipForLoad} recorded ${formatNumber(selectionTotal)} ` +
        `${selectedComplaintLabel} complaints from ${REPORTING_PERIOD_TEXT}${split}.` +
        freshnessNote;
    } else if (selectedBoroughForLoad) {
      insightText.textContent =
        `${boroughSubject(highestBorough.borough)} recorded ` +
        `${formatNumber(highestBorough.count)} ${selectedComplaintLabel} complaints ` +
        `from ${REPORTING_PERIOD_TEXT}.` +
        freshnessNote;
    } else {
      insightText.textContent =
        `${boroughSubject(highestBorough.borough)} had the highest number ` +
        `of ${selectedComplaintLabel} complaints among all five NYC boroughs ` +
        `from ${REPORTING_PERIOD_TEXT}, with ${formatNumber(highestBorough.count)} complaints.` +
        freshnessNote;
    }

    if (selectedZipForLoad) {
      recordResult(selectedBoroughForLoad, selectedZipForLoad, selectedComplaintForLoad, latestRecord, [
        { view: "ZIP total", label: `ZIP ${selectedZipForLoad}`, count: selectionTotal },
        ...buildZipBreakdown(selectedComplaintForLoad, selectionTotal, breakdownRows)
          .map((item) => ({ view: "ZIP category", label: item.label, count: item.count }))
      ]);
      renderZipChart(
        selectedZipForLoad,
        selectedComplaintForLoad,
        selectionTotal,
        breakdownRows
      );
    } else {
      recordResult(selectedBoroughForLoad, selectedZipForLoad, selectedComplaintForLoad, latestRecord, [
        ...chartData.map((item) => ({ view: "Borough", label: formatBoroughName(item.borough), count: item.count })),
        ...(outsideBoroughs > 0 ?
          [{ view: "Not in borough totals", label: "Borough unspecified", count: outsideBoroughs }] : [])
      ]);
      renderBoroughTable(chartData, selectedComplaintLabel);
      populationNote.hidden = outsideBoroughs === 0;
      populationNote.textContent = outsideBoroughs === 0 ? "" :
        `${formatNumber(outsideBoroughs)} ${outsideBoroughs === 1 ? "complaint" : "complaints"} with the borough recorded as ` +
        "\u201cUnspecified\u201d " + `${outsideBoroughs === 1 ? "is" : "are"} not included in the borough totals. ` +
        `${outsideBoroughs === 1 ? "It is" : "They are"} counted in ZIP code results when a ZIP code is recorded.`;
      // Not awaited: a slow or stalled map must not hold up the status, filters or exports.
      loadBoroughMap(requestId, chartData, selectedComplaintLabel, geoAttempt);
    }

    statusMessage.textContent = "Live data loaded successfully." + (linkNotice ? ` ${linkNotice}` : "");
    linkNotice = "";
  } catch (error) {
    if (requestId !== latestRequestId) return;
    console.error(error);

    // Announced once, by the alert; the status line is cleared rather than repeating it.
    showError(describeError(error));
    statusMessage.textContent = "";
    appliedSelection.textContent = "No results (live data could not be loaded)";
    lastResult = null;
    insightText.textContent =
      "Live NYC 311 data could not be loaded, so no complaint figures are shown.";
    dataThrough.textContent = "Unavailable";
    clearResults("Complaint figures are unavailable until the live data loads.");
  } finally {
    if (requestId === latestRequestId) setBusy(false);
  }
}

/** Builds the ZIP breakdown rows from the same population as the ZIP total. */
function buildZipBreakdown(selectedComplaint, selectionTotal, breakdownRows) {
  if (selectedComplaint !== "all") {
    const category = DESCRIPTOR_CATEGORIES.find(
      (item) => item.value === COMPLAINT_FILTERS[selectedComplaint]
    );
    return [{ label: category.label, count: selectionTotal }];
  }

  const counts = Object.fromEntries((breakdownRows || []).map((row) => [
    row.descriptor_2,
    Number(row.complaint_count) || 0
  ]));

  const breakdown = DESCRIPTOR_CATEGORIES
    .filter((item) => item.alwaysShow || counts[item.value] > 0)
    .map((item) => ({ label: item.label, count: counts[item.value] || 0 }));

  const categorizedTotal = breakdown.reduce((sum, item) => sum + item.count, 0);
  const unrecorded = selectionTotal - categorizedTotal;

  if (unrecorded > 0) {
    breakdown.push({ label: UNRECORDED_CATEGORY_LABEL, count: unrecorded });
  }

  return breakdown;
}

function renderZipChart(
  selectedZip,
  selectedComplaint = "all",
  selectionTotal = 0,
  breakdownRows = null
) {
  const breakdown = buildZipBreakdown(selectedComplaint, selectionTotal, breakdownRows);

  chartTitle.textContent = selectedComplaint === "all" ?
    `ZIP ${selectedZip} Complaint Breakdown` :
    `ZIP ${selectedZip} — ${breakdown[0].label}`;

  zipTableCaption.textContent =
    `ZIP ${selectedZip} complaints by category, ${REPORTING_PERIOD_TEXT}`;
  fillTable(zipTableBody, breakdown);

  if (complaintsChart) {
    complaintsChart.destroy();
  }

  chartMessage.hidden = true;
  chartCanvas.style.display = "block";
  chartCanvas.setAttribute(
    "aria-label",
    `Bar chart of complaints in ZIP ${selectedZip}: ` +
      breakdown.map((item) => `${item.label} ${formatNumber(item.count)}`).join("; ") +
      "."
  );

  complaintsChart = new Chart(chartCanvas, {
    type: "bar",

    data: {
      labels: breakdown.map((item) => item.label),

      datasets: [
        {
          label: "Complaints",
          data: breakdown.map((item) => item.count),
          backgroundColor: [
            "#d97706",
            "#3b82a0",
            "#7c3aed",
            "#64748b",
            "#94a3b8"
          ],
          borderRadius: 7,
          borderSkipped: false
        }
      ]
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      plugins: {
        legend: {
          display: false
        },

        tooltip: {
          callbacks: {
            label(context) {
              return `${formatNumber(context.raw)} complaints`;
            }
          }
        }
      },

      scales: {
        x: {
          title: {
            display: true,
            text: "Complaint Type"
          },

          grid: {
            display: false
          }
        },

        y: {
          beginAtZero: true,

          title: {
            display: true,
            text: "Number of Complaints"
          },

          ticks: {
            callback(value) {
              return formatNumber(value);
            }
          }
        }
      }
    }
  });
}

refreshButton.addEventListener("click", loadComplaintData);
downloadCsvButton.addEventListener("click", downloadCsv);
copyLinkButton.addEventListener("click", copyShareLink);

// Apply Filters is a submit button, so Enter in the ZIP field applies the filters too.
filterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadComplaintData();
});

zipCodeInput.addEventListener("input", () => {
  if (!zipError.hidden && !validateZip(zipCodeInput.value.trim())) {
    clearZipError();
  }
});

const ignoredLinkSettings = applyLinkParams();
if (ignoredLinkSettings.length) {
  linkNotice = ignoredLinkSettings.length === 1 ?
    `This link's ${ignoredLinkSettings[0]} setting was not valid, so it was ignored.` :
    `This link's ${ignoredLinkSettings.join(" and ")} settings were not valid, so they were ignored.`;
}

loadComplaintData();
