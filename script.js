// Grab page elements
const form = document.getElementById("search-form");
const input = document.getElementById("search-input");
const sciFiOnly = document.getElementById("scifi-only");
const statusEl = document.getElementById("status");
const retryBtn = document.getElementById("retry-btn");
const resultsEl = document.getElementById("results");
const detailsEl = document.getElementById("details");
const showImage = document.getElementById("show-image");
const showTitle = document.getElementById("show-title");
const showSummary = document.getElementById("show-summary");
const seasonSelect = document.getElementById("season-select");
const runtimeEl = document.getElementById("runtime-total");
const episodeList = document.getElementById("episode-list");
const canvas = document.getElementById("chart");
const chartText = document.getElementById("chart-text");

// State (what the app remembers)
let lastQuery = "";
let lastResults = [];
let currentShowId = null;   // keeps results tied to the selected show
let seasons = {};           // { 1: [episodes], 2: [episodes], ... }
let lastAction = null;      // what the Retry button should run again

// ---------- Small helpers ----------
function setStatus(message) {
  statusEl.textContent = message;
}
function showRetry(show) {
  retryBtn.classList.toggle("d-none", !show);
}
function htmlToText(html) {
  // TVmaze summaries contain HTML tags; this turns them into plain text
  return new DOMParser().parseFromString(html, "text/html").body.textContent;
}

// ---------- Events ----------
form.addEventListener("submit", function (event) {
  event.preventDefault();
  const query = input.value.trim();
  if (!query) {
    setStatus("Please type a show title.");
    return;
  }
  searchShows(query);
});

sciFiOnly.addEventListener("change", renderResults);

retryBtn.addEventListener("click", function () {
  if (lastAction) lastAction();
});

seasonSelect.addEventListener("change", function () {
  showSeason(Number(seasonSelect.value));
});

// Request 1: search 
async function searchShows(query) {
  lastQuery = query;
  lastAction = function () { searchShows(query); };
  showRetry(false);
  detailsEl.classList.add("d-none");
  resultsEl.innerHTML = "";
  currentShowId = null;
  setStatus("Loading...");

  try {
    const response = await fetch(
      "https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(query)
    );
    if (!response.ok) throw new Error("Request failed: " + response.status);
    lastResults = await response.json();
    renderResults();
  } catch (error) {
    setStatus("Something went wrong while searching. Please check your connection and try again.");
    showRetry(true);
  }
}

function renderResults() {
  if (lastQuery === "") return;
  resultsEl.innerHTML = "";

  const list = sciFiOnly.checked
    ? lastResults.filter(function (item) { return item.show.genres.includes("Science-Fiction"); })
    : lastResults;

  if (lastResults.length === 0) {
    setStatus("No shows found for \"" + lastQuery + "\". Try a different title.");
    return;
  }
  if (list.length === 0) {
    setStatus("None of these results are Science-Fiction. Untick the filter to see all of them.");
    return;
  }

  setStatus(list.length + " shows found. Choose one.");

  list.forEach(function (item) {
    const show = item.show;
    const year = show.premiered ? show.premiered.slice(0, 4) : "Unknown year";
    const genres = show.genres.length ? show.genres.join(", ") : "No genres listed";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "list-group-item list-group-item-action";
    btn.textContent = show.name + " (" + year + ") · " +
                      (show.language || "Unknown language") + " · " + genres;
    btn.addEventListener("click", function () { selectShow(show); });
    resultsEl.appendChild(btn);
  });
}

// Request 2: episodes for the selected show
async function selectShow(show) {
  currentShowId = show.id;
  lastAction = function () { selectShow(show); };
  showRetry(false);
  setStatus("Loading episodes for " + show.name + "...");

  // Show the basic details right away
  detailsEl.classList.remove("d-none");
  showTitle.textContent = show.name;
  showSummary.textContent = show.summary ? htmlToText(show.summary) : "No summary available.";
  if (show.image && show.image.medium) {
    showImage.src = show.image.medium;
    showImage.alt = show.name + " poster";
    showImage.classList.remove("d-none");
  } else {
    showImage.classList.add("d-none");   // fallback for missing image
  }
  showImage.onerror = function () { showImage.classList.add("d-none"); };

  // Clear old show's data so nothing stale is visible
  seasonSelect.innerHTML = "";
  episodeList.innerHTML = "";
  runtimeEl.textContent = "";
  chartText.textContent = "";
  canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);

  try {
    const response = await fetch("https://api.tvmaze.com/shows/" + show.id + "/episodes");
    if (!response.ok) throw new Error("Request failed: " + response.status);
    const episodes = await response.json();

    // If the user clicked a different show while this loaded, ignore this answer
    if (show.id !== currentShowId) return;

    if (episodes.length === 0) {
      setStatus("No episode data is available for " + show.name + ".");
      return;
    }

    seasons = groupBySeason(episodes);
    buildSeasonSelect();
    setStatus(episodes.length + " episodes loaded for " + show.name + ".");
    showSeason(Number(seasonSelect.value));
    showTitle.tabIndex = -1;
    showTitle.focus();   // moves keyboard users to the new content
  } catch (error) {
    if (show.id !== currentShowId) return;
    setStatus("Could not load episodes for " + show.name + ". Please try again.");
    showRetry(true);
  }
}

//Data processing
function groupBySeason(episodes) {
  const grouped = {};
  episodes.forEach(function (ep) {
    if (!grouped[ep.season]) grouped[ep.season] = [];
    grouped[ep.season].push(ep);
  });
  return grouped;
}

function seasonNumbers() {
  return Object.keys(seasons).map(Number).sort(function (a, b) { return a - b; });
}

function buildSeasonSelect() {
  seasonSelect.innerHTML = "";
  seasonNumbers().forEach(function (n) {
    const option = document.createElement("option");
    option.value = n;
    option.textContent = "Season " + n;
    seasonSelect.appendChild(option);
  });
}

// The feature: season list + total runtime 
function showSeason(n) {
  const eps = seasons[n];
  episodeList.innerHTML = "";

  let totalMinutes = 0;
  let missing = 0;

  eps.forEach(function (ep) {
    if (ep.runtime) {
      totalMinutes += ep.runtime;
    } else {
      missing++;
    }
    const li = document.createElement("li");
    li.className = "list-group-item";
    li.textContent = "S" + n + " E" + (ep.number || "Special") + " · " +
                     ep.name + " · " +
                     (ep.runtime ? ep.runtime + " min" : "runtime not listed");
    episodeList.appendChild(li);
  });

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  let text = "Season " + n + ": " + eps.length + " episodes, about " +
             hours + " h " + minutes + " min to watch.";
  if (missing > 0) {
    text += " (" + missing + " episode(s) have no runtime listed and aren't counted.)";
  }
  runtimeEl.textContent = text;

  drawChart(n);
}

// Canvas chart 
function drawChart(selected) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const nums = seasonNumbers();
  const counts = nums.map(function (s) { return seasons[s].length; });
  const max = Math.max.apply(null, counts);

  const left = 40, top = 20, bottom = 30;
  const chartHeight = h - top - bottom;
  const slot = (w - left) / nums.length;
  const barWidth = slot * 0.6;

  ctx.clearRect(0, 0, w, h);
  ctx.font = "12px sans-serif";
  ctx.textAlign = "center";

  // Axes
  ctx.strokeStyle = "#333";
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, h - bottom);
  ctx.lineTo(w, h - bottom);
  ctx.stroke();

  // Bars
  nums.forEach(function (s, i) {
    const barHeight = (counts[i] / max) * chartHeight;
    const x = left + i * slot + (slot - barWidth) / 2;
    const y = h - bottom - barHeight;

    ctx.fillStyle = (s === selected) ? "#0d6efd" : "#9ec5fe";
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#000";
    ctx.fillText(counts[i], x + barWidth / 2, y - 4);
    ctx.fillText("S" + s, x + barWidth / 2, h - 10);
  });

  // Text equivalent for screen readers and anyone who can't see the chart
  const summary = "Episodes per season: " +
    nums.map(function (s, i) { return "Season " + s + ": " + counts[i]; }).join("; ") +
    ". Season " + selected + " is highlighted.";
  chartText.textContent = summary;
  canvas.setAttribute("aria-label", summary);
}