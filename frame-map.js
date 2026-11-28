export function initFrameMap(){
  const map=document.getElementById('frame-map');if(!map)return ()=>{};
  const toggle=document.getElementById('flow-toggle'),close=document.getElementById('flow-close');
  const nav=map.querySelector('.flow-stages'),nodes=[...map.querySelectorAll('.flow-node')];
  const english=document.documentElement.lang==='en',overview=english?'Frame overview':'全帧概览';
  let active=null,lastHeading;
  function keepVisible(){
    if(!active||!nav.clientHeight)return;
    const r=active.getBoundingClientRect(),box=nav.getBoundingClientRect();
    if(r.top<box.top+8)nav.scrollTop+=r.top-box.top-12;
    else if(r.bottom>box.bottom-8)nav.scrollTop+=r.bottom-box.bottom+12;
  }
  function setOpen(open,focus=false){
    map.classList.toggle('is-open',open);toggle.setAttribute('aria-expanded',String(open));
    if(open){
      document.getElementById('toc').classList.remove('open');
      document.getElementById('toc-toggle').setAttribute('aria-expanded','false');
      keepVisible();if(focus)(active||nodes[0]).focus({preventScroll:true});
    }else if(focus)toggle.focus({preventScroll:true});
  }
  toggle.addEventListener('click',()=>setOpen(!map.classList.contains('is-open'),true));
  close.addEventListener('click',()=>setOpen(false,true));
  map.addEventListener('click',event=>{if(event.target.closest('a'))setOpen(false);});
  document.addEventListener('click',event=>{if(!map.contains(event.target)&&!toggle.contains(event.target))setOpen(false);});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&map.classList.contains('is-open')&&!document.getElementById('texture-viewer').open)setOpen(false,true);
  });
  const wide=matchMedia('(min-width:1280px)');wide.addEventListener('change',()=>setOpen(false));
  return heading=>{
    if(!heading||heading.id===lastHeading)return;lastHeading=heading.id;
    const match=/^(\d+)\./.exec(heading.textContent.trim());
    const number=/^H[34]$/.test(heading.tagName)&&match?Number(match[1]):0;
    active=nodes.find(node=>Number(node.dataset.flowStage)===number)||null;
    for(const node of nodes){
      node.classList.toggle('is-current',node===active);
      node.classList.toggle('is-before',!!active&&Number(node.dataset.flowStage)<number);
      if(node===active)node.setAttribute('aria-current','location');else node.removeAttribute('aria-current');
    }
    for(const group of map.querySelectorAll('.flow-group'))group.classList.toggle('is-current',!!active&&group.contains(active));
    const label=active?active.lastElementChild.firstChild.textContent:overview;
    document.getElementById('flow-current').textContent=active?`${String(number).padStart(2,'0')} / ${nodes.length} · ${label}`:overview;
    document.getElementById('flow-group').textContent=active?active.closest('.flow-group').querySelector('.flow-group-name').textContent:(english?'Guide & recap':'导读与回顾');
    const section=document.getElementById('flow-section');section.textContent=heading.textContent.replace(/\s*\[(Graphics|Compute|Transfer).*?\]/,'');section.title=section.textContent;
    toggle.querySelector('b').textContent=active?`${String(number).padStart(2,'0')} · ${label}`:overview;
    keepVisible();
  };
}
