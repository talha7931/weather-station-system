const form = document.querySelector('#reading-form');
const message = document.querySelector('#form-message');
form.addEventListener('submit', (event) => {
  const temperature = Number(document.querySelector('#temperature').value);
  const humidity = Number(document.querySelector('#humidity').value);
  if (temperature < -80 || temperature > 60 || humidity < 0 || humidity > 100 || !Number.isInteger(humidity)) {
    event.preventDefault();
    message.textContent = 'Check the allowed temperature and humidity ranges.';
  }
});
