const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, 'public');
const requestTimeout = 8000;

app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.static(publicDir));

function validateReading(body) {
  const errors = [];
  const station = typeof body.station === 'string' ? body.station.trim() : '';
  const temperatureText = typeof body.temperature === 'string' || typeof body.temperature === 'number'
    ? String(body.temperature).trim() : '';
  const humidityText = typeof body.humidity === 'string' || typeof body.humidity === 'number'
    ? String(body.humidity).trim() : '';
  const temperature = Number(temperatureText);
  const humidity = Number(humidityText);
  if (!station) errors.push('Station name is required.');
  else if (station.length > 60) errors.push('Station name must be 60 characters or fewer.');
  if (!temperatureText) errors.push('Temperature is required.');
  else if (!Number.isFinite(temperature) || temperature < -80 || temperature > 60) errors.push('Temperature must be a number from -80 to 60 °C.');
  if (!humidityText) errors.push('Humidity is required.');
  else if (!Number.isInteger(humidity) || humidity < 0 || humidity > 100) errors.push('Humidity must be a whole number from 0 to 100%.');
  return { errors, reading: { station, temperature, humidity } };
}

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(requestTimeout) });
  if (!response.ok) {
    const error = new Error(`Open-Meteo returned HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
app.get('/api/health', (req, res) => res.json({ status: 'ok', message: 'Weather station server is running.' }));

app.get('/api/weather', async (req, res, next) => {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  if (!city) return res.status(400).json({ error: 'Enter a city to search.' });
  if (city.length > 100) return res.status(400).json({ error: 'City name must be 100 characters or fewer.' });

  try {
    const geocodeUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
    geocodeUrl.search = new URLSearchParams({ name: city, count: '1', language: 'en', format: 'json' });
    const places = await getJson(geocodeUrl);
    const place = places.results?.[0];
    if (!place) return res.status(404).json({ error: `No matching city found for “${city}”.` });

    const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
    forecastUrl.search = new URLSearchParams({
      latitude: String(place.latitude), longitude: String(place.longitude), timezone: 'auto',
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m'
    });
    const forecast = await getJson(forecastUrl);
    if (!forecast.current || !forecast.current_units) throw new Error('Open-Meteo returned incomplete current conditions.');
    return res.json({
      location: { name: place.name, region: place.admin1 || '', country: place.country || '', timezone: forecast.timezone || place.timezone },
      current: forecast.current,
      units: forecast.current_units,
      source: 'Open-Meteo',
      sourceUrl: 'https://open-meteo.com/',
      fetchedAt: new Date().toISOString()
    });
  } catch (error) {
    if (error.status === 429) {
      return res.status(429).json({ error: 'Open-Meteo rate-limited this server. Retrying directly from your browser.' });
    }
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return res.status(504).json({ error: 'Weather service timed out. Please try again.' });
    }
    console.error(`Weather lookup failed: ${error.message}`);
    return res.status(502).json({ error: 'Weather service is temporarily unavailable. Please try again.' });
  }
});

app.post('/api/readings', (req, res) => {
  const { errors, reading } = validateReading(req.body);
  if (errors.length) return res.status(400).json({ errors });
  return res.status(201).json({ message: 'Reading received. These are submitted measurements, not live weather data.', reading, source: 'user-submitted' });
});

app.post('/readings', (req, res) => {
  const { errors, reading } = validateReading(req.body);
  if (errors.length) return res.status(400).send(resultPage('Please correct the following', errors));
  return res.status(201).send(resultPage('Reading received', [
    `Station: ${reading.station}`, `Temperature: ${reading.temperature} °C`, `Humidity: ${reading.humidity}%`,
    'These are submitted station measurements, not live weather data.'
  ]));
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}
function resultPage(title, lines) {
  const items = lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/styles.css"><main class="panel"><p class="eyebrow">Weather Station</p><h1>${escapeHtml(title)}</h1><ul class="results">${items}</ul><p><a href="/">Return to station</a></p></main></html>`;
}

app.use((req, res) => res.status(404).json({ error: 'Not found', path: req.path }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status === 400 || status === 413) return res.status(status).json({ error: status === 413 ? 'Request body is too large.' : 'Malformed request body.' });
  console.error(err.message);
  return res.status(500).json({ error: 'An unexpected server error occurred.' });
});

if (require.main === module) app.listen(PORT, '0.0.0.0', () => console.log(`Weather Station System listening on 0.0.0.0:${PORT}`));
module.exports = app;
