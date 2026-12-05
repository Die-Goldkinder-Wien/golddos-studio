// Shared by the editor header, handbook and setup page. Other disclosures
// (chapter contents, form sections, etc.) keep their normal behaviour.
const menus=[...document.querySelectorAll('details.studio-menu')];
export function closeMenus(except) {
  for(const menu of menus)if(menu!==except && menu.open)menu.open=false;
}

export function onMenuChoice(menu, choose) {
  menu.addEventListener('click',event=>{
    const button=event.target.closest('.menu button:enabled');
    if(!button)return;
    menu.open=false;
    menu.querySelector('summary').focus({preventScroll:true});
    choose(button);
  });
}

for(const menu of menus)menu.addEventListener('toggle',()=>{if(menu.open)closeMenus(menu);});
document.addEventListener('click',e=>{if(!e.target.closest('.studio-menu > summary'))closeMenus();});
document.addEventListener('focusin',e=>closeMenus(e.target.closest('.studio-menu')));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    const open=menus.find(m=>m.open);
    if(open){open.open=false;open.querySelector('summary').focus();}
    return;
  }
  const menu=e.target.closest('.studio-menu');
  if(!menu || !['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const items=[...menu.querySelectorAll('.menu button:enabled, .menu a[href]')];
  if(!items.length)return;
  e.preventDefault();menu.open=true;
  const i=items.indexOf(e.target),last=items.length-1;
  const next={Home:0,End:last,ArrowDown:(i+1)%items.length,ArrowUp:i<=0?last:i-1};
  items[next[e.key]].focus();
});
