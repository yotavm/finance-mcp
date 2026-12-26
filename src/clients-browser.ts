const app = document.querySelector<HTMLSelectElement>('#new-client select');
const callback = document.querySelector<HTMLInputElement>(
  '#new-client [name=callback]',
);
if (app && callback) {
  const syncCallback = () => {
    callback.disabled = app.value !== 'custom';
    callback.required = !callback.disabled;
  };
  app.addEventListener('change', syncCallback);
  window.addEventListener('pageshow', syncCallback);
  syncCallback();
}
