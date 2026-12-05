// Only navigation belongs in session history: stable addresses and the contextual
// return links, never document text, form values, or commands to replay.
const keys=['ref','detail','profile','tab','kind','value','chapter','scene','object','language','tool','folder','file','query','filter','sort'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function readAddress() {
  const p=new URL(location.href).searchParams;
  return {view:p.get('workspace')||'home',...Object.fromEntries(keys.filter(k=>p.has(k)).map(k=>[k,p.get(k)]))};
}

function address(route) {
  const url=new URL(location.href);
  url.hash='';
  for(const key of ['workspace',...keys])url.searchParams.delete(key);
  if(route.view!=='home')url.searchParams.set('workspace',route.view);
  for(const key of keys)if(route[key])url.searchParams.set(key,route[key]);
  return url;
}

export class WorkspaceHistory {
  constructor(bench,run,busy) {
    Object.assign(this,{bench,run,busy});
    window.addEventListener('popstate',event=>{
      if(!this.current)return;
      if(!event.state?.studio){
        // A native in-page anchor (e.g. Skip to workspace) added its own entry.
        this.write('replaceState',this.current.index+1,location.href);return;
      }
      this.pending=event.state.studio;
      this.idle();
    });
  }

  async start() {
    const saved=history.state?.studio,requested=saved?.route??readAddress();
    const direct=new URL(location.href).searchParams.has('workspace');
    this.current=saved??{index:0,route:this.bench.route(),trail:[]};
    this.restoring=true;
    try {
      if(saved||direct)await this.bench.restore(requested,saved?.trail);
    } finally {
      // Adopt the original entry, including a direct ?workspace= link. Back at
      // the first Studio page must still lead to the real preceding website.
      this.restoring=false;
      const actual=this.bench.route();
      const stale=Object.entries(requested).some(([key,value])=>value&&actual[key]!==value);
      if(!this.pending)this.write('replaceState',this.current.index,
        stale&&(saved||direct)?address(actual):location.href);
    }
  }

  write(method,index,url) {
    const entry={index,route:this.bench.route(),trail:[...this.bench.trail]};
    history[method]({...history.state,studio:entry},'',url);
    this.current=entry;
  }

  record(push=true) {
    if(!this.current||this.pending||this.restoring||history.state?.studio?.index!==this.current.index)return;
    const route=this.bench.route(),changed=!same(route,this.current.route);
    if(!changed&&same(this.bench.trail,this.current.trail))return;
    const add=push&&changed;
    this.write(add?'pushState':'replaceState',this.current.index+(add?1:0),changed?address(route):location.href);
  }

  idle() {
    if(this.busy()||!this.current||this.restoring)return;
    const entry=this.pending;
    if(!entry){this.record(false);return;}
    this.pending=null;
    // No redraw (especially no form reset) on returning from a refused move.
    if(entry.index===this.current.index&&same(entry.route,this.bench.route())&&same(entry.trail,this.bench.trail))return;
    this.run(async()=>{
      this.restoring=true;
      let opened=false;
      try {
        opened=await this.bench.restore(entry.route,entry.trail);
        if(opened){
          this.current=entry;
          if(!this.pending)this.write('replaceState',entry.index,
            same(this.bench.route(),entry.route)?location.href:address(this.bench.route()));
        }
      } finally {
        this.restoring=false;
        // popstate is not cancelable. Put the cursor back without pushing a
        // duplicate or erasing Forward when a draft or conflict blocks the move.
        if(!opened&&!this.pending){
          const delta=this.current.index-entry.index;
          if(delta)history.go(delta);
          else this.write('replaceState',entry.index,address(this.bench.route()));
        }
      }
    });
  }
}
