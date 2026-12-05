const form = document.querySelector('#weather-form');
const cityInput = document.querySelector('#city');
const message = document.querySelector('#form-message');
const card = document.querySelector('#weather-card');
const searchButton = document.querySelector('#search-button');

const conditions = {
  0: ['Clear sky', '☀️'], 1: ['Mainly clear', '🌤️'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁️'],
  45: ['Fog', '🌫️'], 48: ['Depositing rime fog', '🌫️'], 51: ['Light drizzle', '🌦️'], 53: ['Moderate drizzle', '🌦️'], 55: ['Dense drizzle', '🌧️'],
  56: ['Light freezing drizzle', '🌧️'], 57: ['Dense freezing drizzle', '🌧️'], 61: ['Slight rain', '🌧️'], 63: ['Moderate rain', '🌧️'], 65: ['Heavy rain', '🌧️'],
  66: ['Light freezing rain', '🌧️'], 67: ['Heavy freezing rain', '🌧️'], 71: ['Slight snow', '🌨️'], 73: ['Moderate snow', '🌨️'], 75: ['Heavy snow', '❄️'], 77: ['Snow grains', '❄️'],
  80: ['Slight rain showers', '🌦️'], 81: ['Moderate rain showers', '🌧️'], 82: ['Violent rain showers', '🌧️'], 85: ['Snow showers', '🌨️'], 86: ['Heavy snow showers', '❄️'],
  95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm with hail', '⛈️'], 99: ['Severe thunderstorm with hail', '⛈️']
};
function safe(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function formatValue(value, unit) {
  return Number.isFinite(value) ? `${Math.round(value * 10) / 10}${unit}` : '—';
}
function renderWeather(data) {
  const current = data.current;
  const units = data.units;
  const [description, icon] = conditions[current.weather_code] || ['Current conditions', '🌤️'];
  const location = [data.location.name, data.location.region, data.location.country].filter(Boolean).join(', ');
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short', timeZone: data.location.timezone || 'UTC' }).format(new Date(current.time));
  const metrics = [
    ['Feels like', formatValue(current.apparent_temperature, units.apparent_temperature)],
    ['Humidity', formatValue(current.relative_humidity_2m, units.relative_humidity_2m)],
    ['Wind', formatValue(current.wind_speed_10m, units.wind_speed_10m)],
    ['Precipitation', formatValue(current.precipitation, units.precipitation)]
  ];
  card.innerHTML = `<div class="weather-head"><div><p class="location">${safe(location)}</p><p class="weather-time">${safe(time)} · local time</p></div><span class="live-label"><i></i> NOW</span></div><div class="weather-main"><span class="weather-icon" aria-hidden="true">${icon}</span><div><div class="temperature">${safe(formatValue(current.temperature_2m, units.temperature_2m))}</div><p class="condition">${safe(description)}</p></div></div><div class="metrics">${metrics.map(([label, value]) => `<div class="metric"><div class="metric-label">${safe(label)}</div><div class="metric-value">${safe(value)}</div></div>`).join('')}</div><p class="attribution">Live data from Open-Meteo · Updated ${safe(new Date(data.fetchedAt).toLocaleTimeString())}</p>`;
  card.hidden = false;
}
async function openMeteoWeather(city) {
  const geocodeUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
  geocodeUrl.search = new URLSearchParams({ name: city, count: '1', language: 'en', format: 'json' });
  const geoResponse = await fetch(geocodeUrl);
  if (!geoResponse.ok) throw new Error(`Open-Meteo location search failed (HTTP ${geoResponse.status}).`);
  const place = (await geoResponse.json()).results?.[0];
  if (!place) throw new Error(`No matching city found for “${city}”.`);

  const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
  forecastUrl.search = new URLSearchParams({
    latitude: String(place.latitude), longitude: String(place.longitude), timezone: 'auto',
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m'
  });
  const weatherResponse = await fetch(forecastUrl);
  if (!weatherResponse.ok) throw new Error(`Open-Meteo weather request failed (HTTP ${weatherResponse.status}).`);
  const forecast = await weatherResponse.json();
  return {
    location: { name: place.name, region: place.admin1 || '', country: place.country || '', timezone: forecast.timezone || place.timezone },
    current: forecast.current,
    units: forecast.current_units,
    source: 'Open-Meteo',
    sourceUrl: 'https://open-meteo.com/',
    fetchedAt: new Date().toISOString()
  };
}
async function search(city) {
  const query = city.trim();
  if (!query) {
    message.textContent = 'Enter a city name to see its weather.';
    cityInput.focus();
    return;
  }
  message.textContent = '';
  searchButton.disabled = true;
  searchButton.textContent = 'Loading…';
  try {
    const response = await fetch(`/api/weather?city=${encodeURIComponent(query)}`, { headers: { Accept: 'application/json' } });
    let data = await response.json();
    if (response.status === 429) {
      message.textContent = 'Using a direct Open-Meteo connection…';
      data = await openMeteoWeather(query);
    } else if (!response.ok) {
      throw new Error(data.error || 'Weather lookup failed.');
    }
    message.textContent = '';
    renderWeather(data);
  } catch (error) {
    message.textContent = error.message === 'Failed to fetch' ? 'Could not reach the weather service. Check your connection and try again.' : error.message;
    if (error.name !== 'AbortError') card.hidden = true;
  } finally {
    searchButton.disabled = false;
    searchButton.innerHTML = 'Search <span aria-hidden="true">→</span>';
  }
}
form.addEventListener('submit', (event) => { event.preventDefault(); search(cityInput.value); });
document.querySelectorAll('[data-city]').forEach((button) => button.addEventListener('click', () => {
  cityInput.value = button.dataset.city;
  search(button.dataset.city);
}));
