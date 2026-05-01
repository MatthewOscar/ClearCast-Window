const ACTIVITIES = {
  walk: {
    label: "Walk",
    windowHours: 2,
    idealTemp: [52, 74],
    hardTemp: [28, 94],
    idealWind: 14,
    hardWind: 27,
    idealAqi: 55,
    hardAqi: 150,
    idealUv: 5,
    hardUv: 9,
    cloudWeight: 0.04,
    precipWeight: 0.28,
    needsDay: false,
  },
  ride: {
    label: "Ride",
    windowHours: 2,
    idealTemp: [56, 79],
    hardTemp: [34, 96],
    idealWind: 11,
    hardWind: 24,
    idealAqi: 50,
    hardAqi: 135,
    idealUv: 6,
    hardUv: 10,
    cloudWeight: 0.02,
    precipWeight: 0.36,
    needsDay: true,
  },
  patio: {
    label: "Patio",
    windowHours: 3,
    idealTemp: [62, 84],
    hardTemp: [42, 98],
    idealWind: 12,
    hardWind: 25,
    idealAqi: 65,
    hardAqi: 155,
    idealUv: 7,
    hardUv: 11,
    cloudWeight: 0.01,
    precipWeight: 0.3,
    needsDay: false,
  },
  stargaze: {
    label: "Stargaze",
    windowHours: 3,
    idealTemp: [44, 76],
    hardTemp: [18, 92],
    idealWind: 10,
    hardWind: 25,
    idealAqi: 55,
    hardAqi: 145,
    idealUv: 99,
    hardUv: 99,
    cloudWeight: 0.58,
    precipWeight: 0.42,
    needsNight: true,
  },
};

const DEFAULT_LOCATION = {
  name: "Chicago",
  admin1: "Illinois",
  country: "United States",
  latitude: 41.8781,
  longitude: -87.6298,
};

const state = {
  activity: "walk",
  units: "fahrenheit",
  location: DEFAULT_LOCATION,
  hourly: [],
  forecastInfo: null,
  isDemo: false,
  lastResults: [],
};

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  loadLocation(DEFAULT_LOCATION);
});

function bindEvents() {
  $("#search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const query = $("#place-input").value.trim();
    if (query.length < 2) {
      setStatus("Enter at least two characters to search for a place.", "warning");
      return;
    }
    handleSearch(query);
  });

  $("#search-results").addEventListener("click", (event) => {
    const button = event.target.closest("[data-result-index]");
    if (!button) return;
    const result = state.lastResults[Number(button.dataset.resultIndex)];
    if (result) {
      $("#search-results").hidden = true;
      $("#place-input").value = result.name;
      loadLocation(toLocation(result));
    }
  });

  $("#activity-tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-activity]");
    if (!button) return;
    state.activity = button.dataset.activity;
    $$("#activity-tabs button").forEach((item) => {
      item.setAttribute("aria-selected", String(item === button));
    });
    render();
  });

  $(".unit-toggle").addEventListener("click", (event) => {
    const button = event.target.closest("[data-unit]");
    if (!button || button.dataset.unit === state.units) return;
    state.units = button.dataset.unit;
    $$(".unit-toggle button").forEach((item) => item.classList.toggle("is-active", item === button));
    loadLocation(state.location);
  });

  $("#refresh-button").addEventListener("click", () => loadLocation(state.location));
  $("#geo-button").addEventListener("click", handleGeolocation);

  $("#best-windows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-hour-index]");
    if (!button) return;
    const target = $(`#hour-${button.dataset.hourIndex}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
  });

  $("#fit-matrix").addEventListener("click", (event) => {
    const button = event.target.closest("[data-fit-activity]");
    if (!button) return;
    const next = button.dataset.fitActivity;
    const tab = $(`[data-activity="${next}"]`);
    if (tab) tab.click();
  });
}

async function handleSearch(query) {
  setLoading(true);
  setStatus(`Searching for ${query}...`);
  try {
    const results = await searchLocations(query);
    if (!results.length) {
      setStatus("No matching places came back from geocoding. Try a larger nearby city.", "warning");
      renderSearchResults([]);
      return;
    }
    state.lastResults = results;
    renderSearchResults(results);
    await loadLocation(toLocation(results[0]), { preserveStatus: true });
  } catch (error) {
    setStatus(`Search failed: ${error.message}`, "error");
  } finally {
    setLoading(false);
  }
}

function handleGeolocation() {
  if (!navigator.geolocation) {
    setStatus("This browser does not expose location services.", "warning");
    return;
  }
  setStatus("Requesting browser location...");
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      loadLocation({
        name: "Current position",
        admin1: "Browser geolocation",
        country: "",
        latitude,
        longitude,
      });
    },
    (error) => {
      setStatus(`Location unavailable: ${error.message}`, "warning");
    },
    { enableHighAccuracy: false, maximumAge: 15 * 60 * 1000, timeout: 10000 },
  );
}

async function searchLocations(query) {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({
    name: query,
    count: "6",
    language: "en",
    format: "json",
  });
  const data = await fetchJson(url);
  return data.results || [];
}

async function loadLocation(location, options = {}) {
  state.location = location;
  state.isDemo = false;
  setLoading(true);
  renderShellLocation();
  if (!options.preserveStatus) {
    setStatus(`Loading live forecast for ${displayPlace(location)}...`);
  }

  try {
    const [forecastResult, airResult] = await Promise.allSettled([
      fetchForecast(location),
      fetchAirQuality(location),
    ]);

    if (forecastResult.status !== "fulfilled") {
      throw forecastResult.reason;
    }

    const forecast = forecastResult.value;
    const air = airResult.status === "fulfilled" ? airResult.value : null;
    state.hourly = mergeHourly(forecast, air).slice(0, 72);
    state.forecastInfo = {
      timezone: forecast.timezone,
      timezoneAbbreviation: forecast.timezone_abbreviation || "",
      currentTime: forecast.current?.time || state.hourly[0]?.time || "",
      source: "live",
      airAvailable: Boolean(air),
    };

    render();
    if (airResult.status === "rejected") {
      setStatus("Live forecast loaded. Air quality is temporarily unavailable, so AQI is omitted.", "warning");
    } else {
      setStatus(
        `Live data loaded from Open-Meteo for ${displayPlace(location)} at ${formatClock(
          state.forecastInfo.currentTime,
        )} ${state.forecastInfo.timezoneAbbreviation}.`,
      );
    }
  } catch (error) {
    state.hourly = buildDemoHourly(location);
    state.forecastInfo = {
      timezone: "local",
      timezoneAbbreviation: "",
      currentTime: state.hourly[0]?.time || "",
      source: "demo",
      airAvailable: true,
    };
    state.isDemo = true;
    render();
    setStatus(`Live API unavailable: ${error.message}. Showing demo data for the interface.`, "warning");
  } finally {
    setLoading(false);
  }
}

async function fetchForecast(location) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(roundCoord(location.latitude)),
    longitude: String(roundCoord(location.longitude)),
    current: "temperature_2m,apparent_temperature,weather_code,precipitation,wind_speed_10m,is_day",
    hourly:
      "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m,is_day",
    daily: "sunrise,sunset",
    timezone: "auto",
    forecast_days: "4",
    temperature_unit: state.units === "fahrenheit" ? "fahrenheit" : "celsius",
    wind_speed_unit: state.units === "fahrenheit" ? "mph" : "kmh",
    precipitation_unit: state.units === "fahrenheit" ? "inch" : "mm",
  });
  return fetchJson(url);
}

async function fetchAirQuality(location) {
  const url = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
  url.search = new URLSearchParams({
    latitude: String(roundCoord(location.latitude)),
    longitude: String(roundCoord(location.longitude)),
    hourly: "us_aqi,pm2_5,ozone,uv_index",
    timezone: "auto",
    forecast_days: "4",
  });
  return fetchJson(url);
}

async function fetchJson(url) {
  const response = await fetch(url.toString());
  if (!response.ok) {
    let reason = `${response.status} ${response.statusText}`;
    try {
      const errorData = await response.json();
      reason = errorData.reason || reason;
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(reason);
  }
  const data = await response.json();
  if (data.error) {
    throw new Error(data.reason || "The API returned an error.");
  }
  return data;
}

function mergeHourly(forecast, air) {
  const weather = forecast.hourly || {};
  const airByTime = new Map();
  if (air?.hourly?.time) {
    air.hourly.time.forEach((time, index) => {
      airByTime.set(time, {
        aqi: readAt(air.hourly.us_aqi, index),
        pm25: readAt(air.hourly.pm2_5, index),
        ozone: readAt(air.hourly.ozone, index),
        uv: readAt(air.hourly.uv_index, index),
      });
    });
  }

  const currentKey = (forecast.current?.time || weather.time?.[0] || "").slice(0, 13);
  const startIndex = Math.max(
    0,
    weather.time?.findIndex((time) => time.slice(0, 13) >= currentKey) ?? 0,
  );

  return (weather.time || []).slice(startIndex).map((time, offset) => {
    const index = startIndex + offset;
    const airHour = airByTime.get(time) || {};
    return {
      time,
      temp: readAt(weather.temperature_2m, index),
      feels: readAt(weather.apparent_temperature, index),
      humidity: readAt(weather.relative_humidity_2m, index),
      precipProb: readAt(weather.precipitation_probability, index),
      precip: readAt(weather.precipitation, index),
      code: readAt(weather.weather_code, index),
      cloud: readAt(weather.cloud_cover, index),
      wind: readAt(weather.wind_speed_10m, index),
      gust: readAt(weather.wind_gusts_10m, index),
      isDay: Boolean(readAt(weather.is_day, index)),
      aqi: airHour.aqi,
      pm25: airHour.pm25,
      ozone: airHour.ozone,
      uv: airHour.uv,
    };
  });
}

function render() {
  if (!state.hourly.length) return;
  const activity = ACTIVITIES[state.activity];
  const scored = state.hourly.map((hour, index) => ({
    ...hour,
    index,
    fit: scoreHour(hour, activity),
  }));
  const windows = computeWindows(scored, activity);
  const best = windows[0];
  const current = scored[0];

  renderShellLocation(best, current);
  renderNow(current, activity);
  renderWindows(windows, activity);
  renderFactors(best, current, activity);
  renderTimeline(scored.slice(0, 48), activity);
  renderFitMatrix();
  renderDailyOutlook(scored, activity);
  renderSource();
}

function renderShellLocation(best, current) {
  $("#rail-location").textContent = state.location.name || "Selected place";
  $("#rail-region").textContent = placeRegion(state.location) || coordinatesLabel(state.location);
  $("#rail-best-score").textContent = best ? `${Math.round(best.score)}/100` : "--";
  $("#rail-next-window").textContent = best ? formatWindowRange(best.start.time, best.endTime) : "--";
  $("#rail-air").textContent = current?.aqi == null ? "n/a" : aqiLabel(current.aqi);
}

function renderNow(current, activity) {
  const condition = weatherInfo(current.code, current.isDay);
  const score = Math.round(current.fit.score);
  const ring = $("#score-ring");
  ring.style.setProperty("--score-deg", `${score * 3.6}deg`);
  ring.style.setProperty("--score-color", scoreColor(score));
  $("strong", ring).textContent = String(score);
  $("#now-title").textContent = `${condition.label} for ${activity.label.toLowerCase()}`;
  $("#stage-glyph").textContent = condition.glyph;
  $(".weather-stage").dataset.tone = stageTone(current, condition);

  $("#now-metrics").innerHTML = [
    metricMarkup("Temp", formatTemp(current.feels ?? current.temp)),
    metricMarkup("Rain", current.precipProb == null ? "n/a" : `${Math.round(current.precipProb)}%`),
    metricMarkup("Wind", formatWind(current.wind)),
    metricMarkup("AQI", current.aqi == null ? "n/a" : String(Math.round(current.aqi))),
  ].join("");
}

function renderWindows(windows, activity) {
  $("#best-title").textContent = `${activity.windowHours}-hour windows for ${activity.label.toLowerCase()}`;
  const list = $("#best-windows");
  if (!windows.length) {
    list.innerHTML = `<li class="note">No upcoming hours are available from the forecast.</li>`;
    return;
  }

  list.innerHTML = windows
    .slice(0, 5)
    .map((window) => {
      const score = Math.round(window.score);
      const tags = window.notes
        .slice(0, 3)
        .map((note) => `<span class="tag">${escapeHtml(note)}</span>`)
        .join("");
      return `
        <li>
          <button class="window-row" type="button" data-hour-index="${window.start.index}">
            <span class="window-score" style="--score-bg:${scoreBg(score)}; --score-fg:${scoreColor(score)}">${score}</span>
            <span>
              <strong>${escapeHtml(formatWindowRange(window.start.time, window.endTime))}</strong>
              <span class="window-summary">${escapeHtml(window.summary)}</span>
              <span class="tag-stack">${tags}</span>
            </span>
          </button>
        </li>
      `;
    })
    .join("");
}

function renderFactors(best, current, activity) {
  const target = best || { hours: [current], score: current.fit.score, notes: current.fit.notes };
  const averages = averageWindow(target.hours);
  const factors = factorScores(averages, activity);
  $("#factor-title").textContent = best
    ? `${Math.round(best.score)}/100 at ${formatClock(best.start.time)}`
    : `${Math.round(current.fit.score)}/100 right now`;

  $("#factor-bars").innerHTML = factors
    .map(
      (factor) => `
        <div class="factor-row">
          <div class="factor-label">
            <span>${escapeHtml(factor.label)}</span>
            <strong>${Math.round(factor.score)}</strong>
          </div>
          <div class="meter">
            <span style="--width:${clamp(factor.score, 0, 100)}%; --bar-color:${scoreColor(factor.score)}"></span>
          </div>
        </div>
      `,
    )
    .join("");

  const notes = target.notes.length ? target.notes : ["Steady enough for a flexible outdoor plan."];
  $("#factor-notes").innerHTML = notes
    .slice(0, 3)
    .map(
      (note, index) =>
        `<div class="note" style="--note-color:${index === 0 ? scoreColor(target.score) : "#c4cbc2"}">${escapeHtml(
          note,
        )}</div>`,
    )
    .join("");
}

function renderTimeline(hours, activity) {
  $("#timeline-title").textContent = `${activity.label} score by hour`;
  $("#timeline").innerHTML = hours
    .map((hour, index) => {
      const score = Math.round(hour.fit.score);
      const condition = weatherInfo(hour.code, hour.isDay);
      return `
        <div id="hour-${hour.index}" class="hour-cell ${index === 0 ? "is-current" : ""}" title="${escapeHtml(
          condition.label,
        )}, ${score}/100">
          <div class="hour-glyph">${condition.glyph}</div>
          <div class="bar-track">
            <span style="height:${Math.max(8, score)}%; --bar-color:${scoreColor(score)}"></span>
          </div>
          <strong>${score}</strong>
          <small>${escapeHtml(formatClock(hour.time))}</small>
        </div>
      `;
    })
    .join("");
}

function renderFitMatrix() {
  const rows = Object.entries(ACTIVITIES).map(([id, activity]) => {
    const scored = state.hourly.map((hour, index) => ({ ...hour, index, fit: scoreHour(hour, activity) }));
    const best = computeWindows(scored, activity)[0];
    return { id, label: activity.label, score: best ? Math.round(best.score) : 0 };
  });

  $("#fit-matrix").innerHTML = rows
    .map(
      (row) => `
        <button class="fit-row" type="button" data-fit-activity="${row.id}" aria-label="View ${row.label}">
          <strong>${escapeHtml(row.label)}</strong>
          <span class="fit-bar">
            <span style="--width:${row.score}%; --bar-color:${scoreColor(row.score)}"></span>
          </span>
          <em>${row.score}</em>
        </button>
      `,
    )
    .join("");
}

function renderDailyOutlook(scored, activity) {
  const groups = groupByDay(scored);
  $("#daily-outlook").innerHTML = groups
    .slice(0, 4)
    .map((group) => {
      const windows = computeWindows(group.hours, activity);
      const best = windows[0];
      const score = best ? Math.round(best.score) : Math.round(avg(group.hours.map((hour) => hour.fit.score)));
      const caution = dailyCaution(group.hours, activity);
      return `
        <div class="daily-card">
          <span>
            <strong>${escapeHtml(formatDayLabel(group.day))}</strong>
            <span>${best ? escapeHtml(`Best around ${formatClock(best.start.time)}`) : "Limited hourly data"} · ${escapeHtml(
              caution,
            )}</span>
          </span>
          <span class="daily-score" style="--score-bg:${scoreBg(score)}; --score-fg:${scoreColor(score)}">${score}</span>
        </div>
      `;
    })
    .join("");
}

function renderSource() {
  const badge = $("#source-badge");
  if (state.isDemo) {
    badge.textContent = "Demo data";
    return;
  }
  const air = state.forecastInfo?.airAvailable ? "forecast + AQI" : "forecast only";
  badge.textContent = `Open-Meteo ${air}`;
}

function renderSearchResults(results) {
  const box = $("#search-results");
  if (!results.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }

  box.hidden = false;
  box.innerHTML = results
    .map(
      (result, index) => `
        <button class="search-result-button" type="button" data-result-index="${index}">
          <span>
            <strong>${escapeHtml(result.name)}</strong>
            <span>${escapeHtml(placeRegion(result) || coordinatesLabel(result))}</span>
          </span>
          <span>${escapeHtml(result.timezone || "")}</span>
        </button>
      `,
    )
    .join("");
}

function computeWindows(scoredHours, activity) {
  const size = activity.windowHours;
  const windows = [];
  for (let index = 0; index <= scoredHours.length - size; index += 1) {
    const hours = scoredHours.slice(index, index + size);
    if (hours.some((hour) => hour.fit.score == null)) continue;
    const score = avg(hours.map((hour) => hour.fit.score));
    windows.push({
      start: hours[0],
      endTime: addHoursIso(hours[hours.length - 1].time, 1),
      hours,
      score,
      notes: summarizeWindowNotes(hours, activity),
      summary: summarizeWindow(hours, activity),
    });
  }

  const sorted = windows.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const window of sorted) {
    const farEnough = picked.every(
      (item) => Math.abs(item.start.index - window.start.index) >= Math.max(size, 3),
    );
    if (farEnough) picked.push(window);
    if (picked.length >= 6) break;
  }
  return picked.sort((a, b) => b.score - a.score);
}

function scoreHour(hour, activity) {
  let score = 100;
  const notes = [];
  const tempPenalty = rangePenalty(hour.feels ?? hour.temp, activity.idealTemp, activity.hardTemp, 28);
  score -= tempPenalty;
  if (tempPenalty <= 4) notes.push("comfortable temperature");
  if (tempPenalty > 14) notes.push("temperature is outside the sweet spot");

  const precipPenalty = (hour.precipProb ?? 0) * activity.precipWeight + (hour.precip ?? 0) * precipAmountWeight();
  score -= Math.min(44, precipPenalty);
  if ((hour.precipProb ?? 0) <= 18) notes.push("low rain risk");
  if ((hour.precipProb ?? 0) >= 45) notes.push("rain risk is elevated");

  const windPenalty = rangePenalty(hour.wind, [0, activity.idealWind], [0, activity.hardWind], 22);
  const gustPenalty = Math.max(0, (hour.gust ?? 0) - activity.hardWind) * 0.7;
  score -= windPenalty + Math.min(12, gustPenalty);
  if ((hour.wind ?? 0) <= activity.idealWind) notes.push("manageable wind");
  if (windPenalty > 10) notes.push("wind may be annoying");

  const aqi = hour.aqi ?? 42;
  const aqiPenalty = rangePenalty(aqi, [0, activity.idealAqi], [0, activity.hardAqi], 26);
  score -= aqiPenalty;
  if (hour.aqi != null && hour.aqi <= 50) notes.push("good air quality");
  if (hour.aqi != null && hour.aqi >= 101) notes.push("air quality is a concern");

  if (activity.needsNight) {
    if (hour.isDay) {
      score -= 42;
      notes.push("daylight limits sky viewing");
    } else {
      notes.push("night sky window");
    }
    score -= Math.min(42, (hour.cloud ?? 50) * activity.cloudWeight);
    if ((hour.cloud ?? 100) <= 30 && !hour.isDay) notes.push("lower cloud cover");
    if ((hour.cloud ?? 0) >= 65) notes.push("clouds may block the sky");
  } else {
    score -= Math.min(8, (hour.cloud ?? 0) * activity.cloudWeight);
    if (activity.needsDay && !hour.isDay) {
      score -= 18;
      notes.push("after dark");
    }
    const uvPenalty = rangePenalty(hour.uv ?? 0, [0, activity.idealUv], [0, activity.hardUv], 12);
    score -= uvPenalty;
    if ((hour.uv ?? 0) >= activity.hardUv) notes.push("UV is intense");
  }

  const humidityPenalty = humidityDiscomfort(hour.humidity, activity);
  score -= humidityPenalty;
  if (humidityPenalty > 7) notes.push("humidity may feel sticky");

  return {
    score: clamp(score, 0, 100),
    notes: unique(notes).slice(0, 5),
  };
}

function factorScores(values, activity) {
  const temp = 100 - rangePenalty(values.feels ?? values.temp, activity.idealTemp, activity.hardTemp, 100);
  const rain = 100 - Math.min(100, (values.precipProb ?? 0) * 0.9 + (values.precip ?? 0) * precipAmountWeight());
  const wind = 100 - rangePenalty(values.wind, [0, activity.idealWind], [0, activity.hardWind], 100);
  const air = 100 - rangePenalty(values.aqi ?? 42, [0, activity.idealAqi], [0, activity.hardAqi], 100);
  const sky = activity.needsNight
    ? (values.isDayRatio > 0.25 ? 55 : 100) - Math.min(80, (values.cloud ?? 50) * 0.72)
    : 100 - rangePenalty(values.uv ?? 0, [0, activity.idealUv], [0, activity.hardUv], 70);

  return [
    { label: "Temperature", score: clamp(temp, 0, 100) },
    { label: "Rain risk", score: clamp(rain, 0, 100) },
    { label: "Wind", score: clamp(wind, 0, 100) },
    { label: "Air quality", score: clamp(air, 0, 100) },
    { label: activity.needsNight ? "Sky clarity" : "Sun exposure", score: clamp(sky, 0, 100) },
  ];
}

function summarizeWindow(hours, activity) {
  const values = averageWindow(hours);
  if (activity.needsNight && values.cloud <= 35 && values.precipProb <= 20) {
    return `${Math.round(values.cloud)}% cloud cover with quiet rain risk.`;
  }
  if (values.precipProb >= 45) {
    return `${Math.round(values.precipProb)}% rain risk, but other factors still compete.`;
  }
  if (values.wind >= activity.hardWind - 3) {
    return `${formatWind(values.wind)} wind is the main tradeoff.`;
  }
  if (values.aqi != null && values.aqi >= 101) {
    return `${aqiLabel(values.aqi)} air; consider a lighter plan.`;
  }
  return `${formatTemp(values.feels ?? values.temp)} feel, ${Math.round(values.precipProb ?? 0)}% rain, ${formatWind(
    values.wind,
  )} wind.`;
}

function summarizeWindowNotes(hours, activity) {
  const values = averageWindow(hours);
  const notes = [];
  if ((values.feels ?? values.temp) >= activity.idealTemp[0] && (values.feels ?? values.temp) <= activity.idealTemp[1]) {
    notes.push("comfort zone");
  }
  if ((values.precipProb ?? 0) <= 20) notes.push("dry odds");
  if ((values.wind ?? 0) <= activity.idealWind) notes.push("calm enough");
  if (values.aqi != null && values.aqi <= 50) notes.push("clean air");
  if (activity.needsNight && values.cloud <= 35 && values.isDayRatio < 0.2) notes.push("clearer night");
  if (!notes.length) notes.push("best available balance");
  return notes;
}

function dailyCaution(hours, activity) {
  const values = averageWindow(hours);
  if (activity.needsNight && values.cloud >= 65) return "clouds are the limiter";
  if ((values.precipProb ?? 0) >= 45) return "watch rain chances";
  if ((values.wind ?? 0) >= activity.hardWind - 2) return "wind is the limiter";
  if (values.aqi != null && values.aqi >= 101) return "air quality is the limiter";
  if ((values.uv ?? 0) >= activity.hardUv && !activity.needsNight) return "midday UV is high";
  return "no major limiter";
}

function averageWindow(hours) {
  return {
    temp: avgDefined(hours.map((hour) => hour.temp)),
    feels: avgDefined(hours.map((hour) => hour.feels)),
    humidity: avgDefined(hours.map((hour) => hour.humidity)),
    precipProb: avgDefined(hours.map((hour) => hour.precipProb)),
    precip: avgDefined(hours.map((hour) => hour.precip)),
    cloud: avgDefined(hours.map((hour) => hour.cloud)),
    wind: avgDefined(hours.map((hour) => hour.wind)),
    gust: avgDefined(hours.map((hour) => hour.gust)),
    aqi: avgDefined(hours.map((hour) => hour.aqi)),
    uv: avgDefined(hours.map((hour) => hour.uv)),
    isDayRatio: avg(hours.map((hour) => (hour.isDay ? 1 : 0))),
  };
}

function groupByDay(hours) {
  const map = new Map();
  hours.forEach((hour) => {
    const key = hour.time.slice(0, 10);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(hour);
  });
  return Array.from(map.entries()).map(([day, dayHours]) => ({ day, hours: dayHours }));
}

function buildDemoHourly(location) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const baseTemp = state.units === "fahrenheit" ? 68 : 20;
  const swing = state.units === "fahrenheit" ? 13 : 7;
  const windBase = state.units === "fahrenheit" ? 9 : 14;
  const hours = [];

  for (let index = 0; index < 96; index += 1) {
    const date = new Date(now.getTime() + index * 60 * 60 * 1000);
    const hour = date.getHours();
    const dayPhase = Math.sin(((hour - 7) / 24) * Math.PI * 2);
    const unsettled = Math.max(0, Math.sin((index - 9) / 7));
    const clearNight = hour >= 21 || hour <= 4;
    const cloud = clamp(34 + unsettled * 44 - (clearNight ? 16 : 0) + Math.sin(index / 5) * 12, 5, 98);
    hours.push({
      time: toLocalIso(date),
      temp: Math.round(baseTemp + dayPhase * swing + Math.sin(index / 11) * 4),
      feels: Math.round(baseTemp + dayPhase * swing + Math.sin(index / 8) * 5),
      humidity: clamp(58 + unsettled * 18 + Math.sin(index / 4) * 8, 28, 92),
      precipProb: clamp(12 + unsettled * 52 + Math.sin(index / 6) * 8, 0, 92),
      precip: unsettled > 0.72 ? 0.04 : 0,
      code: demoWeatherCode(cloud, unsettled),
      cloud,
      wind: clamp(windBase + Math.sin(index / 3) * 5 + unsettled * 5, 2, 30),
      gust: clamp(windBase + 7 + Math.sin(index / 3) * 8 + unsettled * 8, 5, 42),
      isDay: hour >= 6 && hour <= 19,
      aqi: clamp(38 + unsettled * 38 + Math.sin(index / 10) * 12, 18, 130),
      pm25: clamp(6 + unsettled * 12, 2, 36),
      ozone: clamp(52 + dayPhase * 24, 18, 105),
      uv: hour >= 8 && hour <= 17 ? clamp(Math.sin(((hour - 8) / 9) * Math.PI) * 8, 0, 9) : 0,
    });
  }

  return hours;
}

function demoWeatherCode(cloud, unsettled) {
  if (unsettled > 0.8) return 61;
  if (unsettled > 0.55) return 51;
  if (cloud > 78) return 3;
  if (cloud > 42) return 2;
  return 1;
}

function weatherInfo(code, isDay) {
  const numericCode = Number(code);
  if ([0, 1].includes(numericCode)) return { label: isDay ? "Clear" : "Clear night", glyph: isDay ? "☼" : "☾" };
  if (numericCode === 2) return { label: "Partly cloudy", glyph: "◐" };
  if (numericCode === 3) return { label: "Overcast", glyph: "☁" };
  if ([45, 48].includes(numericCode)) return { label: "Fog", glyph: "≋" };
  if ([51, 53, 55, 56, 57].includes(numericCode)) return { label: "Drizzle", glyph: "☂" };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(numericCode)) return { label: "Rain", glyph: "☂" };
  if ([71, 73, 75, 77, 85, 86].includes(numericCode)) return { label: "Snow", glyph: "✳" };
  if ([95, 96, 99].includes(numericCode)) return { label: "Thunder", glyph: "ϟ" };
  return { label: "Variable", glyph: "~" };
}

function stageTone(hour, condition) {
  if (!hour.isDay) return "night";
  if (["Rain", "Drizzle", "Thunder", "Snow"].includes(condition.label)) return "rain";
  if (["Clear", "Clear night"].includes(condition.label)) return "clear";
  return "cloud";
}

function rangePenalty(value, ideal, hard, maxPenalty) {
  if (value == null || Number.isNaN(value)) return 0;
  const [idealLow, idealHigh] = ideal;
  const [hardLow, hardHigh] = hard;
  if (value >= idealLow && value <= idealHigh) return 0;
  if (value < hardLow || value > hardHigh) return maxPenalty;
  if (value < idealLow) {
    return ((idealLow - value) / Math.max(1, idealLow - hardLow)) * maxPenalty;
  }
  return ((value - idealHigh) / Math.max(1, hardHigh - idealHigh)) * maxPenalty;
}

function humidityDiscomfort(humidity, activity) {
  if (humidity == null || activity.needsNight) return 0;
  if (humidity <= 68) return 0;
  return Math.min(10, (humidity - 68) * 0.36);
}

function precipAmountWeight() {
  return state.units === "fahrenheit" ? 260 : 11;
}

function metricMarkup(label, value) {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function scoreColor(score) {
  if (score >= 82) return "#2d7d46";
  if (score >= 68) return "#087e8b";
  if (score >= 52) return "#d4a017";
  if (score >= 36) return "#d95d39";
  return "#b8332f";
}

function scoreBg(score) {
  if (score >= 82) return "#e4f1e8";
  if (score >= 68) return "#e0f0f2";
  if (score >= 52) return "#f5edcf";
  if (score >= 36) return "#f8e5dc";
  return "#f5dddc";
}

function aqiLabel(value) {
  const aqi = Math.round(value);
  if (aqi <= 50) return `${aqi} good`;
  if (aqi <= 100) return `${aqi} moderate`;
  if (aqi <= 150) return `${aqi} sensitive`;
  if (aqi <= 200) return `${aqi} unhealthy`;
  return `${aqi} poor`;
}

function formatTemp(value) {
  if (value == null || Number.isNaN(value)) return "n/a";
  return `${Math.round(value)}°${state.units === "fahrenheit" ? "F" : "C"}`;
}

function formatWind(value) {
  if (value == null || Number.isNaN(value)) return "n/a";
  return `${Math.round(value)} ${state.units === "fahrenheit" ? "mph" : "km/h"}`;
}

function formatClock(iso) {
  if (!iso) return "--";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(parseLocalIso(iso));
}

function formatWindowRange(startIso, endIso) {
  return `${formatDayShort(startIso)} ${formatClock(startIso)} to ${formatClock(endIso)}`;
}

function formatDayShort(iso) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
  }).format(parseLocalIso(iso));
}

function formatDayLabel(dayIso) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(parseLocalIso(`${dayIso}T12:00`));
}

function addHoursIso(iso, hours) {
  const date = parseLocalIso(iso);
  date.setHours(date.getHours() + hours);
  return toLocalIso(date);
}

function parseLocalIso(iso) {
  const normalized = iso.length === 16 ? `${iso}:00` : iso;
  return new Date(normalized);
}

function toLocalIso(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function displayPlace(location) {
  return [location.name, location.admin1].filter(Boolean).join(", ");
}

function placeRegion(location) {
  return [location.admin1, location.country].filter(Boolean).join(", ");
}

function coordinatesLabel(location) {
  return `${roundCoord(location.latitude)}, ${roundCoord(location.longitude)}`;
}

function toLocation(result) {
  return {
    name: result.name,
    admin1: result.admin1 || result.admin2 || "",
    country: result.country || "",
    latitude: result.latitude,
    longitude: result.longitude,
  };
}

function roundCoord(value) {
  return Math.round(Number(value) * 10000) / 10000;
}

function readAt(values, index) {
  const value = values?.[index];
  return value == null ? null : value;
}

function avg(values) {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function avgDefined(values) {
  const filtered = values.filter((value) => value != null && !Number.isNaN(value));
  if (!filtered.length) return null;
  return avg(filtered);
}

function unique(values) {
  return Array.from(new Set(values));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function setStatus(message, type = "info") {
  const line = $("#status-line");
  line.textContent = message;
  line.classList.toggle("is-warning", type === "warning");
  line.classList.toggle("is-error", type === "error");
}

function setLoading(isLoading) {
  document.body.classList.toggle("loading", isLoading);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
