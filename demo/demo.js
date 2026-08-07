const params = new URLSearchParams(location.search);
if (params.get("embed") === "1") document.body.classList.add("embed");

const attentionByScenario = {
  normal: `<article><strong>Rain after 2 PM</strong><p>Move the park window earlier or bring the afternoon inside.</p></article>`,
  shifted: `<article><strong>Rain moved to 5 PM</strong><p>The outdoor window now extends through midafternoon.</p></article>`,
  expired: `<article class="error"><strong>Weather source expired</strong><p>Current conditions and forecast are withheld until fresh evidence arrives.</p></article>`
};
const forecastByScenario = {
  normal: [
    ["Partly cloudy", "12% rain"], ["Bright", "16% rain"], ["Clouds building", "24% rain"],
    ["Humid", "38% rain"], ["Showers", "53% rain"], ["Storms", "68% rain"]
  ],
  shifted: [
    ["Partly cloudy", "8% rain"], ["Bright", "10% rain"], ["Bright", "12% rain"],
    ["Humid", "17% rain"], ["Clouds building", "24% rain"], ["Cloudy", "31% rain"]
  ]
};

const scenarioButtons = [...document.querySelectorAll("[data-scenario]")];
const horizon = document.querySelector("#horizon-status");
const weatherChip = document.querySelector("#weather-chip");
const attentionItems = document.querySelector("#attention-items");
const safeWeather = document.querySelector("#weather-safe");
const unsafeWeather = document.querySelector("#weather-unsafe");
const weatherTrust = document.querySelector("#weather-trust");
const weatherGuidance = document.querySelector("#weather-guidance");
const rainMetric = document.querySelector(".weather-metrics div:nth-child(2) dd");
const forecastGrid = document.querySelector("#forecast-grid");
const forecastUnavailable = document.querySelector("#forecast-unavailable");
const forecastSummary = document.querySelector("#forecast-summary");
const weatherLedger = document.querySelector("#weather-ledger");
let currentScenario = "normal";

function setForecast(name) {
  const points = forecastByScenario[name] || forecastByScenario.normal;
  [...forecastGrid.children].forEach((item, index) => {
    item.querySelector("span").textContent = points[index][0];
    item.querySelector("small").textContent = points[index][1];
  });
}

function setScenario(name, { announce = true } = {}) {
  currentScenario = ["normal", "shifted", "expired"].includes(name) ? name : "normal";
  const expired = currentScenario === "expired";
  const shifted = currentScenario === "shifted";

  scenarioButtons.forEach((button) => {
    const active = button.dataset.scenario === currentScenario;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  horizon.classList.toggle("degraded", expired);
  horizon.querySelector("b").textContent = expired ? "1 of 2 domains decision-ready" : "2 domains decision-ready";
  weatherChip.classList.toggle("source-error", expired);
  weatherChip.innerHTML = expired
    ? "<strong>Weather</strong> expired"
    : `<strong>Weather</strong> fresh ${shifted ? "14" : "12"}m ago`;
  attentionItems.innerHTML = attentionByScenario[currentScenario];
  safeWeather.hidden = expired;
  unsafeWeather.hidden = !expired;
  weatherTrust.classList.toggle("source-error", expired);
  weatherTrust.textContent = expired ? "Expired" : "Derived · fresh";
  forecastGrid.hidden = expired;
  forecastUnavailable.hidden = !expired;
  forecastSummary.textContent = expired
    ? "No decision-safe forecast points are currently available."
    : shifted
      ? "Six bounded points from the refreshed forecast; rain now arrives later."
      : "Six bounded forecast points from the current consensus feed.";

  if (!expired) {
    setForecast(currentScenario);
    rainMetric.textContent = shifted ? "38%" : "62%";
    weatherGuidance.innerHTML = shifted
      ? "<p><strong>Updated outdoor window:</strong> 8 AM–2:30 PM</p><p>Rain is now expected closer to 5 PM.</p>"
      : "<p><strong>Best outdoor window:</strong> 8–10:30 AM</p><p>Storm chance rises after lunch.</p>";
  }

  weatherLedger.innerHTML = expired
    ? `<h3>Weather</h3><p><b>Quality</b> unavailable</p><p><b>Freshness</b> expired</p><p><b>Decision safe</b> false</p><p><b>Source</b> <a href="sample/weather.json">sample/weather.json</a></p>`
    : `<h3>Weather</h3><p><b>Quality</b> derived consensus</p><p><b>Freshness</b> ${shifted ? "14" : "12"} minutes</p><p><b>Boundary</b> expires after 6 hours</p><p><b>Source</b> <a href="sample/weather.json">sample/weather.json</a></p>`;

  if (announce) {
    document.dispatchEvent(new CustomEvent("recompose:scenario", { detail: { name: currentScenario } }));
  }
}

scenarioButtons.forEach((button) => button.addEventListener("click", () => setScenario(button.dataset.scenario)));
const requestedScenario = params.get("scenario");
setScenario(requestedScenario === "degraded" ? "expired" : requestedScenario, { announce: false });

const dialog = document.querySelector("#source-dialog");
const dialogTitle = document.querySelector("#dialog-title");
const dialogBody = document.querySelector("#dialog-body");

function sourceDetails(kind) {
  if (kind === "calendar") {
    return {
      title: "Calendar",
      rows: [["Authority", "source-owned"], ["Quality", "authoritative"], ["Horizon", "72 hours"], ["Limit", "12 events"], ["Source", "sample/calendar.json"]]
    };
  }
  if (currentScenario === "expired") {
    return {
      title: "Weather",
      rows: [["Authority", "derived consensus"], ["Freshness", "expired"], ["Decision safe", "false"], ["Reason", "6-hour boundary exceeded"], ["Source", "sample/weather.json"]]
    };
  }
  return {
    title: "Weather",
    rows: [["Authority", "derived consensus"], ["Fresh", `under 2 hours (${currentScenario === "shifted" ? "14" : "12"}m)`], ["Expires", "after 6 hours"], ["Limit", "6 forecast points"], ["Source", "sample/weather.json"]]
  };
}

function renderSourceRows(rows) {
  const list = document.createElement("dl");
  list.className = "source-list";
  rows.forEach(([key, value]) => {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = key;
    if (key === "Source") {
      const link = document.createElement("a");
      link.href = value;
      link.textContent = value;
      description.append(link);
    } else {
      description.textContent = value;
    }
    row.append(term, description);
    list.append(row);
  });
  dialogBody.replaceChildren(list);
}

document.querySelectorAll("[data-inspect]").forEach((button) => button.addEventListener("click", () => {
  const details = sourceDetails(button.dataset.inspect);
  dialogTitle.textContent = details.title;
  renderSourceRows(details.rows);
  dialog.showModal();
}));
