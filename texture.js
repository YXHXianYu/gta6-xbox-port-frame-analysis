export function nativePoint(x, y, height, flip) { return {x: Math.floor(x), y: flip ? height - 1 - Math.floor(y) : Math.floor(y)}; }
export function alignedRect(x0,y0,x1,y1,ratio){
  const x=Math.round(x0*ratio)/ratio,y=Math.round(y0*ratio)/ratio;
  return {x,y,w:Math.round(x1*ratio)/ratio-x,h:Math.round(y1*ratio)/ratio-y};
}
export function half(v) {
  const e = (v >>> 10) & 31, m = v & 1023, sign = v & 32768 ? -1 : 1;
  return sign * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
}
function uf(v, bits) {
  const e = v >>> bits, m = v & ((1 << bits) - 1);
  return e === 0 ? m * 2 ** (-14 - bits) : e === 31 ? (m ? NaN : Infinity) : (1 + m / 2 ** bits) * 2 ** (e - 15);
}
export function layout(format) {
  if (format === 'D32S8') return {bpp:8, labels:['D','S']};
  if (format === 'D16') return {bpp:2, labels:['D']};
  if (format === 'R11G11B10_FLOAT') return {bpp:4, labels:['R','G','B']};
  if (format === 'R10G10B10A2_UNORM') return {bpp:4, labels:['R','G','B','A']};
  const parts = [...format.matchAll(/([RGBA])(\d+)/g)];
  if (!parts.length) throw new Error('Unsupported texture format: ' + format);
  return {bpp:parts.reduce((n,p)=>n+Number(p[2])/8,0), labels:parts.map(p=>p[1]), bits:Number(parts[0][2]), floating:format.endsWith('_FLOAT'), uint:format.endsWith('_UINT')};
}
export function pixelReader(bytes, format) {
  const spec = layout(format), v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return index => {
    const off = index * spec.bpp;
    let raw, values;
    if (format === 'D32S8') values = [v.getFloat32(off,true),v.getUint8(off+4)];
    else if (format === 'D16') { raw=[v.getUint16(off,true)]; values=[raw[0]/65535]; }
    else if (format === 'R11G11B10_FLOAT') {const n=v.getUint32(off,true);raw=[n&2047,(n>>>11)&2047,n>>>22];values=[uf(raw[0],6),uf(raw[1],6),uf(raw[2],5)];}
    else if (format === 'R10G10B10A2_UNORM') {const n=v.getUint32(off,true);raw=[n&1023,(n>>>10)&1023,(n>>>20)&1023,n>>>30];values=[raw[0]/1023,raw[1]/1023,raw[2]/1023,raw[3]/3];}
    else {
      raw=spec.labels.map((_,c)=>spec.bits===8?v.getUint8(off+c):spec.bits===16?v.getUint16(off+c*2,true):v.getUint32(off+c*4,true));
      values=spec.floating?raw.map((n,c)=>spec.bits===16?half(n):v.getFloat32(off+c*4,true)):spec.uint?raw:raw.map(n=>n/(2**spec.bits-1));
    }
    return {values,raw,labels:spec.labels};
  };
}
export const decodePixel = (bytes,index,format) => pixelReader(bytes,format)(index);
export function displayPixel(values, labels, state) {
  let rgb;
  const index=labels.indexOf(state.channel);
  if (index>=0) rgb=[values[index],values[index],values[index]];
  else if (labels[0]==='D' || values.length===1) rgb=[values[0],values[0],values[0]];
  else rgb=[values[0]??0,values[1]??0,values[2]??0];
  if (state.mode==='normal' && index<0) {
    let x=values[0]*2-1,z=values[1]*2-1,y=1-Math.abs(x)-Math.abs(z);
    if(y<0){const a=x;x=(1-Math.abs(z))*(a>=0?1:-1);z=(1-Math.abs(a))*(z>=0?1:-1);}
    const l=Math.hypot(x,y,z)||1;rgb=[x/l*.5+.5,y/l*.5+.5,z/l*.5+.5];
  } else rgb=rgb.map(v=>{
    if(Number.isNaN(v))return 1;if(!Number.isFinite(v))return v>0?1:0;
    v*=2**state.exposure;
    if(state.mode==='hdr')v=(Math.max(0,v)/(1+Math.max(0,v)))**(1/2.2);
    else if(state.mode==='depth')v=Math.log1p(Math.max(0,v)*1000)/Math.log1p(1000);
    else if(state.mode==='linear-depth')v=Math.log1p(Math.max(0,v))/Math.log1p(2000);
    else if(state.mode==='signed')v=v*.5+.5;
    return (v-state.black)/(state.white-state.black||1);
  });
  const alpha=state.channel==='RGBA'&&labels.includes('A')?values[labels.indexOf('A')]:1;
  return [...rgb.map(v=>Math.round(Math.max(0,Math.min(1,v))*255)),Math.round(Math.max(0,Math.min(1,alpha))*255)];
}
