export function restoreDelta(delta,base){
  if(delta.length!==base.length)throw Error('Invalid texture reference');
  const result=new Uint8Array(delta.length);for(let i=0;i<result.length;i++)result[i]=delta[i]^base[i];return result;
}
export function decodeTransport(bytes,encoded=false){
  if(!encoded)return bytes;
  if(bytes.byteLength<6)throw Error('Invalid texture transport');
  const mode=bytes[0],bpp=bytes[1],n=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(2,true),data=bytes.subarray(6);
  if(!bpp||bpp>16||!n||n*bpp>32*1024*1024)throw Error('Invalid texture dimensions');
  if(mode===0){if(data.length!==n*bpp)throw Error('Invalid texture data');return data;}
  const result=new Uint8Array(n*bpp);
  if(mode===1||mode===2){
    if(data.length!==result.length)throw Error('Invalid texture byte planes');
    for(let c=0;c<bpp;c++){let previous=0;for(let p=0;p<n;p++){const value=data[c*n+p];previous=mode===1?(previous+value)&255:previous^value;result[p*bpp+c]=previous;}}
  }else if(mode===3||mode===4){
    const stride=Math.ceil(n/8);if(data.length!==bpp*8*stride)throw Error('Invalid texture bit planes');
    for(let c=0;c<bpp;c++)for(let bit=0;bit<8;bit++){const start=(c*8+bit)*stride;for(let p=0;p<n;p++)result[p*bpp+c]|=((data[start+(p>>3)]>>(p&7))&1)<<bit;}
    if(mode===4)for(let c=0;c<bpp;c++){let previous=0;for(let p=0;p<n;p++){previous^=result[p*bpp+c];result[p*bpp+c]=previous;}}
  }else throw Error('Unknown texture transport');
  return result;
}
