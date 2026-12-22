// Fetch weather for the four fixed South Australian scenario locations.
// The caller owns gameplay state, caching, and offline fallback.
export async function requestForecast() {
    const url = 'https://api.open-meteo.com/v1/forecast'
      + '?latitude=-34.93,-34.55,-35.55,-35.78'
      + '&longitude=138.60,138.95,138.62,137.21'
      + '&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
      + '&hourly=precipitation_probability'
      + '&forecast_days=1&models=best_match';
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tid = setTimeout(() => { if (ctrl) ctrl.abort(); }, 4500);
  try {
    const resp = await fetch(url, { signal: ctrl ? ctrl.signal : undefined });
    clearTimeout(tid);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const data = await resp.json();
    return Array.isArray(data) ? data : [data];
  } finally {
    clearTimeout(tid);
  }
}
