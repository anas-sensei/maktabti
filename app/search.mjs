const encoder=new TextEncoder();
export function normalize(s){return String(s||'').normalize('NFKD').toLowerCase().replace(/\p{Mark}|[\u0640]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,c=>String(c.charCodeAt(0)&15)).replace(/[^\p{Letter}\p{Number}]+/gu,' ').trim();}
export async function createSearch(wasm){
 const src=wasm||await (async()=>{const r=await fetch(new URL('./search.wasm',import.meta.url));if(!r.ok)throw Error('wasm-load');return r.arrayBuffer();})();
 const {instance:{exports:{memory,contains}}}=await WebAssembly.instantiate(src);
 return {
  encode:values=>encoder.encode(normalize(values.join(' '))),
  query(value){const terms=normalize(value).split(' ').filter(Boolean).map(x=>encoder.encode(x));return (h)=>{
   if(!terms.length)return true;const p=terms.reduce((n,t)=>n+t.length,0), bytes=p+h.length;
   if(bytes>memory.buffer.byteLength)memory.grow(Math.ceil((bytes-memory.buffer.byteLength)/65536));
   const mem=new Uint8Array(memory.buffer);mem.set(h,p);let i=0;for(const t of terms){mem.set(t,i);if(!contains(p,h.length,i,t.length))return false;i+=t.length;}return true;
  };}
 };
}
