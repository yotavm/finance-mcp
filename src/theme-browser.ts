// Only the nonsecret appearance preference is kept in localStorage.
const themeKey = 'finance-theme';
function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme;
  document
    .querySelectorAll<HTMLButtonElement>('[data-theme-toggle]')
    .forEach((button) => {
      button.textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
      button.setAttribute(
        'aria-label',
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
      );
    });
}
try {
  applyTheme(localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark');
} catch {
  applyTheme('dark');
}
document.addEventListener('click', (event) => {
  if (
    !(event.target instanceof Element) ||
    !event.target.closest('[data-theme-toggle]')
  )
    return;
  const theme =
    document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    /* Appearance still works when storage is unavailable. */
  }
});
