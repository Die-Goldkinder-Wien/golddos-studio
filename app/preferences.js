import {onMenuChoice} from './menus.js';

const language=document.getElementById('uiLanguage'),theme=document.getElementById('uiTheme');
const surface=theme.closest('[data-theme]');

function mark(menu,value) {
  for(const button of menu.querySelectorAll('button')){
    if(button.value!==value){button.removeAttribute('aria-current');continue;}
    button.setAttribute('aria-current','true');
    const caption=menu.querySelector('.preference-value');
    caption.textContent=button.textContent;
    if(button.lang)caption.lang=button.lang;
  }
}

// Called after the editor's catalogue has switched: theme choices now have
// their translated captions; language names always come from the registry.
export function syncPreferences() {
  mark(language,document.documentElement.lang);
  mark(theme,surface.dataset.theme);
}

onMenuChoice(theme,button=>{
  surface.dataset.theme=button.value;
  mark(theme,button.value);
  const path=new URL('.',import.meta.url).pathname;
  try {document.cookie=`golddos_studio_theme=${button.value}; Path=${path}; Max-Age=31536000; SameSite=Lax`;}
  catch { /* The theme is still active in this tab when cookies are blocked. */ }
});

// On standalone pages the clicked language button submits its own name/value,
// even without JavaScript. Retain the current reading position when possible.
const form = document.querySelector('form[data-page-language]');
if (form) form.addEventListener('submit',()=>{
  const action = new URL(form.action);
  action.hash = location.hash;
  form.action = action.href;
});
