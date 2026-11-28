export function initFrameGraph(){
  const canvas=document.querySelector('.framegraph-canvas');if(!canvas)return;
  const svg=canvas.querySelector('svg'),nodes=new Map([...canvas.querySelectorAll('[data-stage]')].map(n=>[Number(n.dataset.stage),n]));
  const edges=JSON.parse(document.getElementById('framegraph-connections').textContent),ns='http://www.w3.org/2000/svg';
  function draw(){
    const r=canvas.getBoundingClientRect();svg.setAttribute('viewBox',`0 0 ${canvas.clientWidth} ${canvas.clientHeight}`);
    svg.innerHTML='<defs><marker id="fg-arrow-order" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="#93a19b"/></marker><marker id="fg-arrow-resource" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="#b39443"/></marker></defs>';
    function rect(n){const b=nodes.get(n).getBoundingClientRect();return {x:b.left-r.left,y:b.top-r.top,w:b.width,h:b.height};}
    let bus=0;
    for(const [from,to,kind] of edges){
      const a=rect(from),b=rect(to),same=Math.abs(a.x-b.x)<5;
      let d;
      if(same&&kind==='order'&&to===from+1)d=`M${a.x+a.w/2} ${a.y+a.h}V${b.y-3}`;
      else if(same){
        const right=kind==='resource',rail=right?a.x+a.w+9:a.x-9;
        const x=right?a.x+a.w:a.x,bx=right?b.x+b.w:b.x;
        d=`M${x} ${a.y+a.h/2}H${rail}V${b.y+b.h/2}H${bx}`;
      }else if(kind==='resource'&&b.x-a.x>260){
        const sy=a.y+a.h/2,ty=b.y+b.h/2,left=a.x+a.w+13,right=b.x-13,y=canvas.clientHeight-22-bus++*8;
        d=`M${a.x+a.w} ${sy}H${left}V${y}H${right}V${ty}H${b.x}`;
      }else{
        const sx=a.x+a.w,sy=a.y+a.h/2,tx=b.x,ty=b.y+b.h/2,mx=(sx+tx)/2;
        d=`M${sx} ${sy}C${mx} ${sy},${mx} ${ty},${tx} ${ty}`;
      }
      const path=document.createElementNS(ns,'path');path.setAttribute('d',d);path.setAttribute('class','fg-edge '+kind);path.setAttribute('marker-end',`url(#fg-arrow-${kind})`);path.dataset.from=from;path.dataset.to=to;svg.append(path);
    }
  }
  for(const [id,node] of nodes){
    function highlight(on){canvas.classList.toggle('fg-hover',on);for(const path of svg.querySelectorAll('.fg-edge'))path.classList.toggle('highlight',on&&(Number(path.dataset.from)===id||Number(path.dataset.to)===id));}
    node.addEventListener('pointerenter',()=>highlight(true));node.addEventListener('pointerleave',()=>highlight(false));node.addEventListener('focus',()=>highlight(true));node.addEventListener('blur',()=>highlight(false));
  }
  new ResizeObserver(draw).observe(canvas);document.fonts.ready.then(draw);draw();
}
