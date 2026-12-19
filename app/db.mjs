import {Catalog,photoDigest,validate} from './model.mjs';
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const end=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('storage-aborted'));});
export async function openStore(name='raff-library-v1'){
 const req=indexedDB.open(name,1);
 req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore('ops',{keyPath:'id'});db.createObjectStore('photos');db.createObjectStore('meta');db.createObjectStore('files');db.createObjectStore('acked');};
 const db=await request(req);
 const listen=new BroadcastChannel(name);let onChange=null, cached=null;
 listen.onmessage=()=>{cached=null;onChange?.();};
 const all=(store,keys=false)=>{const x=db.transaction(store).objectStore(store);return request(keys?x.getAllKeys():x.getAll());};
 async function readCatalog(){
  if(cached)return cached;
  const tx=db.transaction(['meta','ops']);const [version,items]=await Promise.all([request(tx.objectStore('meta').get('_ops_rev')),request(tx.objectStore('ops').getAll())]);
  const c=new Catalog({light:true});c.add(items);return cached={c,version:version||0};
 }
 async function photo(id){return request(db.transaction('photos').objectStore('photos').get(id));}
 return {photo,async materialize(o){if(o.kind!=='photo')return o;const jpeg=await photo(o.id);if(!jpeg||await photoDigest(jpeg)!==o.data.digest)throw Error('photo-missing');return {...o,data:{...o.data,jpeg}};},async catalog(){return (await readCatalog()).c;},async meta(k){return request(db.transaction('meta').objectStore('meta').get(k));},
  async set(k,v){if(k==='_ops_rev')throw Error('invalid-meta');const tx=db.transaction('meta','readwrite'),done=end(tx);tx.objectStore('meta').put(v,k);await done;},
  async bind(value){
   const tx=db.transaction('meta','readwrite'),done=end(tx),m=tx.objectStore('meta'),r=m.get('binding');let mismatch=false;
   r.onsuccess=()=>{const x=r.result;if(x&&(x.sub!==value.sub||x.email!==value.email||x.library!==value.library)){mismatch=true;tx.abort();}else m.put(value,'binding');};
   try{await done;}catch(e){if(mismatch)throw Error('wrong-account');throw e;}
  },
  async seen(){return new Set(await all('files',true));},async acked(){return new Set(await all('acked',true));},
  async commit(items=[],{file,ack=[]}={}){
   const pixels=new Map();
   for(const o of items){validate(o);if(o.kind!=='photo')continue;const jpeg=o.data?.jpeg;if(typeof jpeg!=='string'||jpeg.length>2400000||await photoDigest(jpeg)!==o.data.digest)throw Error('invalid-photo');pixels.set(o.id,jpeg);}
   const light=items.map(o=>o.kind==='photo'?{...o,data:{w:o.data.w,h:o.data.h,digest:o.data.digest}}:o);
   for(let attempt=0;attempt<5;attempt++){
    const state=items.length?await readCatalog():null;
    const additions=state?state.c.check(light):[];
    const tx=db.transaction(['ops','photos','files','acked','meta'],'readwrite'),done=end(tx), os=tx.objectStore('ops'), meta=tx.objectStore('meta');let retry=false;
    const writes=()=>{for(const i of additions){os.add(i);if(i.kind==='photo')tx.objectStore('photos').add(pixels.get(i.id),i.id);}if(additions.length)meta.put(state.version+1,'_ops_rev');if(file)tx.objectStore('files').put(true,file);for(const k of ack)tx.objectStore('acked').put(true,k);};
    if(state){const rev=meta.get('_ops_rev');rev.onsuccess=()=>{if((rev.result||0)!==state.version){retry=true;tx.abort();}else writes();};}else writes();
    try{await done;}catch(e){if(retry){cached=null;continue;}throw e;}
    if(additions.length){if(cached===state){for(const i of additions)state.c.apply(i);state.version++;}listen.postMessage('ops');}return;
   }throw Error('storage-busy');
  },onChange(fn){onChange=fn;},close(){listen.close();db.close();}
 };
}
