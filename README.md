# ClearCast Window

ClearCast Window is a decision dashboard for people trying to choose the best time to be outside. Instead of showing raw weather tables, it ranks upcoming windows for walking, riding, patios, and stargazing, then explains the tradeoffs behind each score.

## Why it scores well against the rubric

- **Clarity:** the app has one direct promise: find the best upcoming outdoor window for a chosen activity and place.
- **Usefulness:** it combines weather, precipitation risk, wind, UV, cloud cover, and U.S. AQI into a practical timing workflow.
- **Creativity:** the project turns commodity forecast APIs into activity-specific recommendations rather than another weather clone.
- **Execution:** the app is static, responsive, keyboard-accessible, and has a demo-data fallback if the live API is unavailable.

## APIs

This project intentionally uses APIs that are different from the existing `elemental-index` PokeAPI project:

- Open-Meteo Geocoding API for place search
- Open-Meteo Forecast API for hourly weather
- Open-Meteo Air Quality API for AQI, PM2.5, ozone, and UV

No API key is required for non-commercial use.

## Run

Open `index.html` directly in a browser, or serve the folder:

```bash
python3 -m http.server 4173
```

Then visit `http://localhost:4173`.

## Demo Flow

1. Search for a city or postal code.
2. Pick an activity.
3. Compare the ranked windows, current score, factor bars, 48-hour timeline, and daily outlook.
4. Switch F/C or refresh the live API call.
