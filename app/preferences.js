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

// On standalone pages PHP renders the current lesson or setup error in the new language.
const form = document.querySelector('form[data-page-language]');
if (form) form.elements.ui.onchange = () => {
  const action = new URL(form.action);
  action.hash = location.hash;
  form.action = action.href;
  form.requestSubmit();
};
