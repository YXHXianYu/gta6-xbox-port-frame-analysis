import {openViewer,warmViewer} from './viewer.js';
import {initFrameGraph} from './framegraph.js';
import {initFrameMap} from './frame-map.js';
initFrameGraph();
const updateFrameMap=initFrameMap();
for(const button of document.querySelectorAll('[data-figure]')){
  const warm=()=>warmViewer().catch(()=>{});
  button.addEventListener('pointerenter',warm,{once:true});button.addEventListener('focus',warm,{once:true});
  button.addEventListener('click',()=>openViewer(button.dataset.figure,button).catch(console.error));
}
const toc=document.getElementById('toc'),toggle=document.getElementById('toc-toggle');
toggle.addEventListener('click',()=>{const open=toc.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});
for(const link of toc.querySelectorAll('a'))link.addEventListener('click',()=>{toc.classList.remove('open');toggle.setAttribute('aria-expanded','false');});
for(const link of document.querySelectorAll('#toc a,.graph-shortcut,.fg-node,.flow-node,.flow-overview'))link.addEventListener('click',event=>{
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  if(!links.has(link.hash.slice(1)))return;
  event.preventDefault();navigate(link.hash,true);
});
function navigate(hash,push=false){
  const target=document.getElementById(hash.slice(1));if(!target||!links.has(target.id))return;
  if(push)history.pushState(null,'',hash);
  target.setAttribute('tabindex','-1');target.scrollIntoView({behavior:'instant',block:'start'});target.focus({preventScroll:true});
  // Several short final sections can share the same clamped scroll position.
  navigation={target,y:window.scrollY};update();
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.getElementById('texture-viewer').open){toc.classList.remove('open');toggle.setAttribute('aria-expanded','false');}});
const links=new Map([...toc.querySelectorAll('a')].map(a=>[a.hash.slice(1),a]));
const headings=[...document.querySelectorAll('main h2[id],main h3[id],main h4[id]')];
let scheduled=false,active,navigation;
function update(){
  scheduled=false;const amount=window.scrollY/Math.max(1,document.documentElement.scrollHeight-window.innerHeight);
  document.getElementById('reading-progress').style.width=Math.min(100,Math.max(0,amount*100))+'%';
  const offset=(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0)+2;
  let current=headings[0];for(const h of headings){if(h.getBoundingClientRect().top<=offset)current=h;else break;}
  if(window.scrollY>0&&document.documentElement.scrollHeight-window.innerHeight-window.scrollY<=2)current=headings.at(-1);
  if(navigation&&Math.abs(window.scrollY-navigation.y)<=2)current=navigation.target;else navigation=null;
  updateFrameMap(current);
  const next=links.get(current?.id);if(next&&next!==active){active?.classList.remove('active');active?.removeAttribute('aria-current');next.classList.add('active');next.setAttribute('aria-current','location');active=next;
    const r=next.getBoundingClientRect(),container=toc.querySelector('nav'),cr=container.getBoundingClientRect();if(r.top<cr.top||r.bottom>cr.bottom)container.scrollTop+=r.top-cr.top-cr.height*.3;
  }
}
function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(update);}}
window.addEventListener('scroll',schedule,{passive:true});
window.addEventListener('resize',()=>{navigation=null;schedule();});
function restore(){navigation=null;requestAnimationFrame(()=>{navigate(location.hash);schedule();});}
window.addEventListener('popstate',restore);
window.addEventListener('hashchange',restore);
new ResizeObserver(schedule).observe(document.getElementById('article'));
document.fonts.ready.then(schedule);update();if(location.hash)restore();
function math(){if(!window.katex)return;for(const el of document.querySelectorAll('.math'))try{window.katex.render(el.textContent,el,{displayMode:el.dataset.display==='true',throwOnError:false,trust:false});}catch{}}
if(document.readyState==='loading')window.addEventListener('DOMContentLoaded',math,{once:true});else math();
