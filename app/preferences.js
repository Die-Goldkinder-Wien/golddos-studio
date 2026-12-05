// CSS handles system changes. Switching touches no project state or editor inputs.
const picker = document.getElementById('uiTheme');
if (picker) {
  const surface = picker.closest('[data-theme]');
  picker.value = surface.dataset.theme;
  picker.onchange = () => {
    surface.dataset.theme = picker.value;
    const path = new URL('.', import.meta.url).pathname;
    try { document.cookie = `golddos_studio_theme=${picker.value}; Path=${path}; Max-Age=31536000; SameSite=Lax`; }
    catch { /* The theme is still active in this tab when cookies are blocked. */ }
  };
}

// Setup errors are rendered by PHP. The editor switches language in place in ui.js.
const setup = document.getElementById('setupPreferences');
if (setup) setup.elements.ui.onchange = () => setup.requestSubmit();
