import {layout,pixelReader,decodePixel,displayPixel,nativePoint,alignedRect} from './texture.js';
import {decodeTransport,restoreDelta} from './codec.js';
const $=id=>document.getElementById(id);
const t=(zh,en)=>document.documentElement.lang==='en'?en:zh;
const dialog=$('texture-viewer'), viewport=$('texture-viewport'), canvas=$('texture-canvas'), preview=$('viewer-preview'), ctx=canvas.getContext('2d');
let figures, figure, source, plane, imageSource, state={}, camera={}, generation=0, selectionGeneration=0, rendering=false, pinned=null, opener, pointer=null, hoverSequence=0;
const sources=new Map(), rawCache=new Map(), pending=new Map(), imageCache=new Map();
let completedFrame=document.createElement('canvas'), pendingFrame=document.createElement('canvas'), completedView=null, displayedContent=null;
let cacheBytes=0;
let brotliPromise;
let dependencyPromise;
let figuresPromise,openingGeneration=0;
function getFigures(){
  return figuresPromise??=fetch(document.documentElement.lang==='en'?'figures-en.json':'figures.json').then(r=>{
    if(!r.ok)throw Error(t('纹理目录加载失败','Could not load texture catalog'));return r.json();
  }).catch(e=>{figuresPromise=null;throw e;});
}
function getBrotli(){return brotliPromise??=import('./vendor/brotli/index.web.js').then(m=>m.default).catch(e=>{brotliPromise=null;throw e;});}
function getDependencies(){
  return dependencyPromise??=fetch('dependencies.json').then(r=>{
    if(!r.ok)throw Error(t('纹理索引加载失败','Could not load texture index'));return r.json();
  }).catch(e=>{dependencyPromise=null;throw e;});
}
// Intent warming loads only shared metadata/decoder, never full texture datasets.
export function warmViewer(){return Promise.all([getFigures(),getDependencies(),getBrotli()]);}
function loadingStatus(done,total){
  const progress=total?` · ${done} / ${total}`:'';
  return preview.hidden?t('加载纹理…','Loading texture…')+progress:t('预览已显示 · 原始纹理加载中','Preview · Loading native texture')+progress;
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const unique=a=>[...new Set(a)].sort((a,b)=>a-b);
const options=(el,values,selected)=>{el.replaceChildren(...values.map(v=>{const o=document.createElement('option');o.value=String(v);o.textContent=String(v);o.selected=v===selected;return o;}));};
function clearPin(){pinned=null;$('pixel-unpin').hidden=true;$('pixel-cross').style.display='none';}
function clearReadout(){hoverSequence++;clearPin();$('pixel-coordinates').textContent='—';$('pixel-values').replaceChildren();$('pixel-packed').textContent='';}
async function getSource(id){if(!sources.has(id)){const r=await fetch('datasets/'+id+'.json');if(!r.ok)throw Error(t('资源加载失败','Could not load resource'));sources.set(id,await r.json());}return sources.get(id);}
async function rawTile(tile,depth=0){
  if(depth>7)throw Error(t('纹理依赖异常','Invalid texture dependency'));
  if(tile.memory)return tile.memory;
  if(rawCache.has(tile.url)){const b=rawCache.get(tile.url);rawCache.delete(tile.url);rawCache.set(tile.url,b);return b;}
  if(pending.has(tile.url))return pending.get(tile.url);
  const promise=(async()=>{try{
    // Discover and fetch the entire reference chain while this block is in flight.
    // Byte restoration remains ordered; network requests no longer wait for decoding.
    const basePromise=tile.url.endsWith('.txd')?getDependencies().then(dependencies=>{
      const base=dependencies.deltas[tile.url]?.base;
      if(!base)throw Error(t('纹理引用缺失','Missing texture reference'));
      return rawTile({url:base},depth+1);
    }):Promise.resolve(null);
    const dataPromise=(async()=>{
      const decoder=/\.tx[bd]$/.test(tile.url)?getBrotli():Promise.resolve(null);
      const compressed=fetch(tile.url).then(r=>{
        if(!r.ok)throw Error(t('纹理数据加载失败 · ','Could not load texture data · ')+r.status);
        return r;
      });
      const [brotli,r]=await Promise.all([decoder,compressed]);
      const inflated=brotli?brotli.decompress(new Uint8Array(await r.arrayBuffer())):
        new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      return decodeTransport(inflated,!tile.url.endsWith('.tex')).slice();
    })();
    const [own,base]=await Promise.all([dataPromise,basePromise]);
    const data=base?restoreDelta(own,base):own;
    rawCache.set(tile.url,data);cacheBytes+=data.byteLength;
    while(cacheBytes>72*1024*1024&&rawCache.size>1){const key=rawCache.keys().next().value;cacheBytes-=rawCache.get(key).byteLength;rawCache.delete(key);}
    return data;
  }finally{pending.delete(tile.url);}})();pending.set(tile.url,promise);return promise;
}
function selectedPlane(){return source.planes.find(p=>p.mip===Number($('mip-select').value)&&p.layer===Number($('layer-select').value));}
function updateChannels(){
  const labels=layout(plane.format).labels;
  const channels=labels[0]==='D'?labels:labels.length===1?labels:['RGB',...(labels.includes('A')?['RGBA']:[]),...labels];
  if(!channels.includes(state.channel))state.channel=channels[0];
  $('channel-controls').replaceChildren(...channels.map(channel=>{const b=document.createElement('button');b.textContent=channel;b.dataset.channel=channel;b.setAttribute('aria-pressed',String(state.channel===channel));b.addEventListener('click',()=>{state.channel=channel;updateChannels();queueRender();});return b;}));
}
function syncControls(){
  $('display-mode').value=state.mode;$('exposure-range').value=state.exposure;$('exposure-value').textContent=(state.exposure>0?'+':'')+state.exposure+' EV';
  $('black-value').value=state.black;$('white-value').value=state.white;$('flip-y').checked=state.flip;
  $('slice-range').max=plane.d-1;$('slice-value').max=plane.d-1;$('slice-range').value=state.z;$('slice-value').value=state.z;
  $('slice-group').hidden=plane.d===1;$('layer-group').hidden=source.arraySize<2;
  updateChannels();
  const id=source.resource?'r'+source.resource:source.id;
  $('viewer-title').textContent=id+(source.eventId?' · e'+source.eventId:'');
  $('viewer-meta').textContent=`${plane.w} × ${plane.h}${plane.d>1?' × '+plane.d:''} · ${source.format}${source.arraySize>1?' · Array['+source.arraySize+']':''}`;
}
function setPlane({fit=false,preserve=false}={}){
  const old=plane;plane=selectedPlane();if(!plane)return;
  state.z=clamp(Math.round(state.z||0),0,plane.d-1);
  if(preserve&&old){camera.cx=camera.cx/old.w*plane.w;camera.cy=camera.cy/old.h*plane.h;camera.zoom=clamp(camera.zoom*old.w/plane.w,.001,4096);}
  clearReadout();syncControls();if(fit)fitView();else queueRender();
}
function fitView(all=false){
  if(!plane)return;
  let crop=all?null:figure.defaults.crop;
  if(crop&&plane.mip!==(figure.sources[Number($('source-select').value)]?.mip||0))crop=null;
  let x=0,y=0,w=plane.w,h=plane.h;
  if(crop){x=clamp(crop[0],0,plane.w-1);y=state.flip?plane.h-crop[3]:crop[1];w=Math.min(plane.w-x,crop[2]-crop[0]);h=Math.min(plane.h,crop[3]-crop[1]);}
  const rect=viewport.getBoundingClientRect();camera={cx:x+w/2,cy:y+h/2,zoom:clamp(Math.min(rect.width/w,rect.height/h)*.94,.001,4096)};
  queueRender();
}
function resetDefaults(){
  const d=figure.defaults||{}, ref=figure.sources[Number($('source-select').value)];
  options($('mip-select'),unique(source.planes.map(p=>p.mip)),ref?.mip||0);
  options($('layer-select'),unique(source.planes.filter(p=>p.mip===Number($('mip-select').value)).map(p=>p.layer)),ref?.layer||0);
  const mode=['hdr','depth','linear-depth','signed','normal'].includes(d.mode)?d.mode:'linear';
  state={channel:d.channel!=null?'RGBA'[d.channel]:'RGB',mode,exposure:Math.log2(d.scale||1),black:d.limits?.[0]??0,white:d.limits?.[1]??1,z:d.z??64,flip:source.flip};
  if(d.mode?.startsWith('stencil')){state.channel='S';state.white=255;state.mode='linear';}
  setPlane({fit:true});
}
async function chooseSource(){
  const token=++selectionGeneration;generation++;plane=null;imageSource=null;
  document.querySelector('.viewer-controls').inert=true;
  $('load-status').textContent=loadingStatus();
  const loaded=await getSource(figure.sources[Number($('source-select').value)].id);
  if(token!==selectionGeneration||!dialog.open)return;
  source=loaded;
  resetDefaults();
}
async function openImage(){
  const token=++selectionGeneration;plane=null;
  const response=await fetch(figure.original||figure.preview);
  if(!response.ok)throw Error(t('资源加载失败','Could not load resource'));
  // Chromium does not decode SVG blobs through createImageBitmap. An image element
  // supports both vector schematics and raster originals without changing their pixels.
  const url=URL.createObjectURL(await response.blob()),img=new Image();
  let c;
  try{
    img.src=url;await img.decode();
    if(!dialog.open||token!==selectionGeneration)return;
    c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);
  }finally{URL.revokeObjectURL(url);}
  const width=c.width,height=c.height;
  const data=c.getContext('2d').getImageData(0,0,width,height).data;
  source={id:'IMAGE',format:'RGBA8 · sRGB',flip:false,arraySize:1,planes:[{mip:0,layer:0,w:width,h:height,d:1,format:'R8G8B8A8_SRGB',slices:[[{x:0,y:0,w:width,h:height,memory:new Uint8Array(data.buffer),url:figure.id}]]}]};
  imageSource=source;options($('source-select'),['IMAGE'],'IMAGE');$('source-select').disabled=true;
  resetDefaults();
}
export async function openViewer(id,button){
  const opening=++openingGeneration;
  opener=button;clearReadout();generation++;selectionGeneration++;plane=null;imageSource=null;displayedContent=null;completedView=null;
  canvas.hidden=true;delete canvas.dataset.ready;
  const thumbnail=button?.querySelector('img');
  preview.hidden=!thumbnail;preview.src=thumbnail?.currentSrc||thumbnail?.src||'';
  $('viewer-title').textContent=t('图片预览','Image preview');$('viewer-meta').textContent='';
  $('load-status').textContent=loadingStatus();
  document.querySelector('.viewer-controls').inert=true;document.querySelector('.viewport-bar').inert=true;
  if(!dialog.open)dialog.showModal();document.body.classList.add('viewer-open');
  viewport.focus({preventScroll:true});
  // Start shared work before waiting for the figure catalog.
  warmViewer().catch(()=>{});
  try{
    figures=await getFigures();if(opening!==openingGeneration||!dialog.open)return;
    figure=figures[id];if(!figure)throw Error(t('图片不存在','Image not found'));
    $('source-select').disabled=false;$('pixel-coordinates').textContent='—';$('pixel-values').replaceChildren();$('pixel-packed').textContent='';
    if(figure.sources.length){
      $('source-select').replaceChildren(...figure.sources.map((ref,i)=>{const o=document.createElement('option');o.value=i;o.textContent=ref.id+(figure.sources.length>1?(i===0?' · Before':' · After'):'');return o;}));
      if(figure.sources.length>1)$('source-select').value=figure.sources.length-1;
      await chooseSource();
    }else await openImage();
    viewport.focus({preventScroll:true});
  }catch(e){if(opening===openingGeneration&&dialog.open)$('load-status').textContent=e.message;}
}
function close(){dialog.close();}
dialog.addEventListener('close',()=>{if(dialog.open)return;openingGeneration++;generation++;selectionGeneration++;plane=null;hoverSequence++;document.body.classList.remove('viewer-open');clearPin();preview.hidden=true;preview.removeAttribute('src');imageCache.forEach(c=>{c.width=0;c.height=0;});imageCache.clear();completedView=null;displayedContent=null;for(const c of [completedFrame,pendingFrame]){c.width=0;c.height=0;}delete canvas.dataset.ready;opener?.focus({preventScroll:true});});
$('viewer-close').addEventListener('click',close);
dialog.addEventListener('click',e=>{if(e.target===dialog)close();});
function queueRender(){
  generation++;
  if(rendering)return;
  rendering=true;requestAnimationFrame(()=>{rendering=false;render().catch(e=>{if(dialog.open)$('load-status').textContent=e.message;});});
}
function tileMapping(tile,captured,scale,format){
  const w=Math.max(1,Math.min(tile.w,Math.ceil(tile.w*scale))),h=Math.max(1,Math.min(tile.h,Math.ceil(tile.h*scale)));
  return {w,h,key:tile.url+'|'+format+'|'+JSON.stringify(captured)+'|'+w+','+h};
}
function mappedTile(tile,bytes,mapping,format,captured){
  const {w,h,key}=mapping;
  if(imageCache.has(key)){const c=imageCache.get(key);imageCache.delete(key);imageCache.set(key,c);return c;}
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const context=c.getContext('2d'),image=context.createImageData(w,h),read=pixelReader(bytes,format);
  for(let y=0;y<h;y++){
    const sy=Math.min(tile.h-1,Math.floor((y+.5)*tile.h/h));
    for(let x=0;x<w;x++){
      const sx=Math.min(tile.w-1,Math.floor((x+.5)*tile.w/w)),p=read(sy*tile.w+sx);
      image.data.set(displayPixel(p.values,p.labels,captured),(y*w+x)*4);
    }
  }
  context.putImageData(image,0,0);imageCache.set(key,c);
  while(imageCache.size>96){const k=imageCache.keys().next().value,old=imageCache.get(k);old.width=0;old.height=0;imageCache.delete(k);}
  return c;
}
function contentKey(p=plane,captured=state){return JSON.stringify([figure.id,source.id,p.mip,p.layer,captured]);}
function presentFrame(frame,view){
  // Resizing clears a canvas. Keep the visible surface intact until its replacement is ready.
  if(canvas.width!==frame.width)canvas.width=frame.width;
  if(canvas.height!==frame.height)canvas.height=frame.height;
  canvas.style.width=view.w+'px';canvas.style.height=view.h+'px';
  ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='copy';ctx.drawImage(frame,0,0);ctx.globalCompositeOperation='source-over';
  displayedContent=view.key;updateCross();
}
async function render(){
  if(!dialog.open||!plane||!camera.zoom)return;
  const token=generation, p=plane,captured={...state},cam={...camera},r=viewport.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
  const frame=pendingFrame,paint=frame.getContext('2d'),view={key:contentKey(p,captured),w:r.width,h:r.height,cam,dpr};
  const width=Math.round(r.width*dpr),height=Math.round(r.height*dpr);
  if(!width||!height)return;
  if(frame.width!==width)frame.width=width;
  if(frame.height!==height)frame.height=height;
  paint.setTransform(1,0,0,1,0,0);paint.clearRect(0,0,width,height);
  paint.setTransform(dpr,0,0,dpr,0,0);paint.imageSmoothingEnabled=false;
  const ox=r.width/2-cam.cx*cam.zoom,oy=r.height/2-cam.cy*cam.zoom;
  const reuse=completedView?.key===view.key;
  if(reuse){
    // Reproject the last complete view immediately while newly exposed tiles load.
    const old=completedView,ratio=cam.zoom/old.cam.zoom;
    const x=ox-(old.w/2-old.cam.cx*old.cam.zoom)*ratio,y=oy-(old.h/2-old.cam.cy*old.cam.zoom)*ratio;
    paint.drawImage(completedFrame,x,y,old.w*ratio,old.h*ratio);
  }
  const jobs=p.slices[captured.z].filter(t=>{const y=captured.flip?p.h-t.y-t.h:t.y;return ox+(t.x+t.w)*cam.zoom>=0&&ox+t.x*cam.zoom<r.width&&oy+(y+t.h)*cam.zoom>=0&&oy+y*cam.zoom<r.height;});
  let done=0,index=0;$('zoom-value').textContent=(cam.zoom*100).toFixed(cam.zoom<.1?1:0)+'%';
  canvas.dataset.ready='false';
  const draw=(tile,bitmap)=>{
    const top=captured.flip?p.h-tile.y-tile.h:tile.y;
    const dest=alignedRect(ox+tile.x*cam.zoom,oy+top*cam.zoom,ox+(tile.x+tile.w)*cam.zoom,oy+(top+tile.h)*cam.zoom,dpr);
    // Replace each tile, including its alpha, instead of blending it over the reused image.
    paint.clearRect(dest.x,dest.y,dest.w,dest.h);
    paint.save();paint.translate(dest.x,dest.y+(captured.flip?dest.h:0));paint.scale(1,captured.flip?-1:1);
    paint.drawImage(bitmap,0,0,dest.w,dest.h);paint.restore();
  };
  const missing=[];
  for(const tile of jobs){
    const mapping=tileMapping(tile,captured,cam.zoom*dpr,p.format),bitmap=imageCache.get(mapping.key);
    if(bitmap){imageCache.delete(mapping.key);imageCache.set(mapping.key,bitmap);draw(tile,bitmap);done++;}
    else missing.push({tile,mapping});
  }
  if(reuse)presentFrame(frame,view);
  $('load-status').textContent=done===jobs.length?'':loadingStatus(done,jobs.length);
  const worker=async()=>{while(index<missing.length&&token===generation){
    const {tile,mapping}=missing[index++],bytes=await rawTile(tile);
    if(token!==generation)return;
    const bitmap=mappedTile(tile,bytes,mapping,p.format,captured);
    draw(tile,bitmap);
    done++;$('load-status').textContent=done===jobs.length?'':loadingStatus(done,jobs.length);
    await new Promise(resolve=>setTimeout(resolve,0));
  }};
  await Promise.all(Array.from({length:Math.min(4,missing.length)},worker));
  if(token===generation&&dialog.open){
    presentFrame(frame,view);pendingFrame=completedFrame;completedFrame=frame;completedView=view;
    preview.hidden=true;canvas.hidden=false;document.querySelector('.viewer-controls').inert=false;document.querySelector('.viewport-bar').inert=false;
    canvas.dataset.ready='true';canvas.dataset.generation=String(token);canvas.dataset.z=String(captured.z);canvas.dataset.mip=String(p.mip);canvas.dataset.layer=String(p.layer);
  }
}
function zoom(factor,point){
  if(!plane)return;
  const r=viewport.getBoundingClientRect(),anchor=point||{x:r.width/2,y:r.height/2};
  const nx=camera.cx+(anchor.x-r.width/2)/camera.zoom,ny=camera.cy+(anchor.y-r.height/2)/camera.zoom;
  const next=clamp(camera.zoom*factor,.001,4096);
  camera.cx=nx-(anchor.x-r.width/2)/next;camera.cy=ny-(anchor.y-r.height/2)/next;camera.zoom=next;queueRender();
}
function displayPoint(event){const r=viewport.getBoundingClientRect();return {x:camera.cx+(event.clientX-r.left-r.width/2)/camera.zoom,y:camera.cy+(event.clientY-r.top-r.height/2)/camera.zoom};}
function updateCross(){
  if(!pinned||!plane)return;
  const r=viewport.getBoundingClientRect(),x=r.width/2+(pinned.x+.5-camera.cx)*camera.zoom,y=r.height/2+((state.flip?plane.h-1-pinned.y:pinned.y)+.5-camera.cy)*camera.zoom;
  const cross=$('pixel-cross');cross.style.display='block';cross.style.left=x+'px';cross.style.top=y+'px';
}
const number=v=>Number.isNaN(v)?'NaN':!Number.isFinite(v)?String(v):Number.isInteger(v)?String(v):Math.abs(v)>0&&Math.abs(v)<.00001?v.toExponential(7):Number(v.toPrecision(9)).toString();
async function inspect(event,pin=false){
  if(!plane||!dialog.open||pinned&&!pin||displayedContent!==contentKey())return;
  const pos=displayPoint(event),p=plane,z=state.z,pt=nativePoint(pos.x,pos.y,p.h,state.flip);
  if(pt.x<0||pt.y<0||pt.x>=p.w||pt.y>=p.h)return;
  const sequence=++hoverSequence,token=generation;
  if(source.redactions?.some(r=>pt.x>=r.x&&pt.x<r.x+r.w&&pt.y>=r.y&&pt.y<r.y+r.h)){
    $('pixel-coordinates').textContent=`x ${pt.x} · y ${pt.y}`;
    $('pixel-values').replaceChildren();$('pixel-packed').textContent='🔒 UID';return;
  }
  const tile=p.slices[z].find(t=>pt.x>=t.x&&pt.x<t.x+t.w&&pt.y>=t.y&&pt.y<t.y+t.h);
  const bytes=await rawTile(tile);
  if(sequence!==hoverSequence||token!==generation||!dialog.open)return;
  const sample=decodePixel(bytes,(pt.y-tile.y)*tile.w+pt.x-tile.x,p.format);
  if(pin){pinned=pt;$('pixel-unpin').hidden=false;updateCross();}
  $('pixel-coordinates').textContent=`x ${pt.x} · y ${pt.y}${p.d>1?' · z '+z:''}`;
  $('pixel-coordinates').dataset.x=pt.x;$('pixel-coordinates').dataset.y=pt.y;
  $('pixel-values').replaceChildren(...sample.labels.map((label,i)=>{const row=document.createElement('div'),name=document.createElement('b'),v=document.createElement('span');name.textContent=label;v.className='v';v.textContent=number(sample.values[i]);v.dataset.value=String(sample.values[i]);v.dataset.channel=label;row.append(name,v);return row;}));
  $('pixel-packed').textContent=sample.raw?'RAW  '+sample.raw.map((v,i)=>sample.labels[i]+':'+v).join('  '):'';
}
$('source-select').addEventListener('change',()=>chooseSource().catch(e=>$('load-status').textContent=e.message));
$('mip-select').addEventListener('change',()=>{const layer=Number($('layer-select').value);options($('layer-select'),unique(source.planes.filter(p=>p.mip===Number($('mip-select').value)).map(p=>p.layer)),layer);setPlane({preserve:true});});
$('layer-select').addEventListener('change',()=>setPlane());
function slice(value){state.z=clamp(Math.round(Number(value)||0),0,plane.d-1);$('slice-range').value=state.z;$('slice-value').value=state.z;clearReadout();queueRender();}
$('slice-range').addEventListener('input',e=>slice(e.target.value));$('slice-value').addEventListener('change',e=>slice(e.target.value));
$('display-mode').addEventListener('change',e=>{state.mode=e.target.value;queueRender();});
$('exposure-range').addEventListener('input',e=>{state.exposure=Number(e.target.value);$('exposure-value').textContent=(state.exposure>0?'+':'')+state.exposure+' EV';queueRender();});
for(const [id,key] of [['black-value','black'],['white-value','white']])$(id).addEventListener('change',e=>{const v=Number(e.target.value);if(Number.isFinite(v)){state[key]=v;queueRender();}});
$('flip-y').addEventListener('change',e=>{camera.cy=plane.h-camera.cy;state.flip=e.target.checked;clearPin();queueRender();});
$('zoom-in').addEventListener('click',()=>zoom(1.5));$('zoom-out').addEventListener('click',()=>zoom(1/1.5));
$('zoom-fit').addEventListener('click',()=>fitView());$('zoom-all').addEventListener('click',()=>fitView(true));$('zoom-actual').addEventListener('click',()=>zoom(1/camera.zoom));
$('reset-view').addEventListener('click',()=>resetDefaults());$('pixel-unpin').addEventListener('click',clearPin);
viewport.addEventListener('wheel',e=>{e.preventDefault();if(!plane)return;const r=viewport.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.0015),{x:e.clientX-r.left,y:e.clientY-r.top});},{passive:false});
viewport.addEventListener('pointerdown',e=>{if(!plane)return;pointer={id:e.pointerId,x:e.clientX,y:e.clientY,cx:camera.cx,cy:camera.cy,moved:false};viewport.setPointerCapture(e.pointerId);});
viewport.addEventListener('pointermove',e=>{
  if(pointer&&e.pointerId===pointer.id){const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;if(Math.hypot(dx,dy)>3)pointer.moved=true;if(pointer.moved){camera.cx=pointer.cx-dx/camera.zoom;camera.cy=pointer.cy-dy/camera.zoom;queueRender();}}
  else inspect(e).catch(()=>{});
});
viewport.addEventListener('pointerup',e=>{if(pointer&&e.pointerId===pointer.id){if(!pointer.moved){clearPin();inspect(e,true).catch(()=>{});}pointer=null;}});
viewport.addEventListener('pointercancel',()=>pointer=null);
viewport.addEventListener('keydown',e=>{
  if(!plane)return;
  const deltas={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]};
  if(deltas[e.key]){e.preventDefault();camera.cx+=deltas[e.key][0]/camera.zoom;camera.cy+=deltas[e.key][1]/camera.zoom;queueRender();}
  if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.5);}if(e.key==='-'){e.preventDefault();zoom(1/1.5);}if(e.key==='f')fitView();if(e.key==='1')zoom(1/camera.zoom);
});
new ResizeObserver(()=>{if(dialog.open&&plane)queueRender();}).observe(viewport);
// A narrow, read-only state view keeps native-data verification independent of UI text.
export function snapshot(){return {figure:figure?.id,source:source?.id,plane:plane?{mip:plane.mip,layer:plane.layer,w:plane.w,h:plane.h,d:plane.d}:null,state:{...state},camera:{...camera},cacheBytes};}
