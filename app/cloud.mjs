import {uid, uuid, Catalog,photoDigest} from './model.mjs';
import {encrypt,decrypt} from './secure.mjs';
export const appData='https://www.googleapis.com/auth/drive.appdata';
export const emailScope='https://www.googleapis.com/auth/userinfo.email';
export const userInfo='https://openidconnect.googleapis.com/v1/userinfo';
const files='https://www.googleapis.com/drive/v3/files';
const upload='https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
const allowed=new Set(['openid','email',emailScope,appData]);
const MAX_FILE=6_000_000, TARGET_BYTES=3_000_000;
export function grant(raw){
 const permissions=new Set(String(raw?.scope||'').split(/\s+/).filter(Boolean));
 if(!permissions.has(appData)||!permissions.has('openid')||!(permissions.has('email')||permissions.has(emailScope))||[...permissions].some(x=>!allowed.has(x)))throw Error('wrong-scope');
 const token=raw.access_token, seconds=Number(raw.expires_in);
 if(typeof token!=='string'||!token||/\s/.test(token)||token.length>8192||!Number.isFinite(seconds)||seconds<10||String(raw.token_type).toLowerCase()!=='bearer')throw Error('bad-token');
 return {token,until:Date.now()+Math.min(seconds,3600)*1000};
}
export function drive(session,{fetcher=globalThis.fetch,signal}={}){
 async function request(url,init={}){
  if(!session?.token||session.until<Date.now()+5_000)throw Error('auth-expired');
  const r=await fetcher(url,{...init,headers:{...init.headers,Authorization:`Bearer ${session.token}`},signal,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error(r.status===401?'auth-expired':r.status===403?'drive-denied':r.status===429?'drive-quota':'drive-unavailable');
  return r;
 }
 return {
  async account(){
   const u=await (await request(userInfo)).json();
   if(typeof u.sub!=='string'||!u.sub||u.sub.length>255||typeof u.email!=='string'||!u.email.includes('@')||u.email.length>320||u.email_verified!==true)throw Error('unverified-account');
   return {sub:u.sub,email:u.email};
  },
  async *list(library){
   prefix(library);let pageToken;const visited=new Set();
   do{
    const params=new URLSearchParams({spaces:'appDataFolder',q:`trashed = false and name contains '${prefix(library)}'`,fields:'nextPageToken,incompleteSearch,files(id,name,size)',pageSize:'1000'});if(pageToken)params.set('pageToken',pageToken);
    const p=await (await request(`${files}?${params}`)).json();if(!Array.isArray(p.files)||p.incompleteSearch)throw Error('drive-incomplete');
    for(const f of p.files){const object=f.name?.slice(prefix(library).length);if(f.name?.startsWith(prefix(library))&&uuid.test(object)&&typeof f.id==='string'&&/^[A-Za-z0-9_-]{1,250}$/.test(f.id)&&Number(f.size)>=33&&Number(f.size)<=MAX_FILE)yield {...f,object};else throw Error('invalid-cloud-file');}
    pageToken=p.nextPageToken;if(pageToken&&visited.has(pageToken))throw Error('drive-incomplete');visited.add(pageToken);
   }while(pageToken);
  },
  async get(file){const r=await request(`${files}/${encodeURIComponent(file.id)}?alt=media`);const bytes=new Uint8Array(await r.arrayBuffer());if(bytes.length!==Number(file.size)||bytes.length>MAX_FILE)throw Error('invalid-cloud-file');return bytes;},
  async put(library,object,bytes){
   if(!uuid.test(object)||!(bytes instanceof Uint8Array)||bytes.length>MAX_FILE)throw Error('invalid-cloud-file');
   const boundary=`raff_${uid()}`, meta=JSON.stringify({name:prefix(library)+object,parents:['appDataFolder'],mimeType:'application/octet-stream'});
   const content=new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,bytes,`\r\n--${boundary}--\r\n`]);
   const f=await (await request(upload,{method:'POST',headers:{'Content-Type':`multipart/related; boundary=${boundary}`},body:content})).json();
   if(typeof f.id!=='string'||!/^[A-Za-z0-9_-]{1,250}$/.test(f.id))throw Error('invalid-cloud-file');return f.id;
  }
 };
}
function prefix(library){if(!/^[A-Za-z0-9_-]{22}$/.test(library))throw Error('invalid-library');return `raff_v1_${library}_`;}
export const matching=(binding,account,library)=>binding?.sub===account.sub&&binding.email===account.email&&binding.library===library;
export async function syncOnce({store,cloud,session,binding,signal,uploadChanges=true}){
 const account=await cloud.account();
 if(!matching(binding,account,session.id))throw Error('wrong-account');
 const ns=`${binding.sub}:${session.id}:`, handles=await store.seen(), ack=await store.acked();
 const remote=new Catalog(), packets=[],present=new Set();
 for await(const file of cloud.list(session.id)){
  if(signal?.aborted)throw Error('disconnected');present.add(ns+file.id);if(handles.has(ns+file.id))continue;
  const items=await decrypt(await cloud.get(file),session,'change',file.object);
  if(!Array.isArray(items)||!items.length||items.length>500)throw Error('invalid-cloud-data');
  // Stage all new data before any write. A damaged pack must not cause a partial pull or upload.
  remote.add(items);for(const x of items)if(x.kind==='photo'&&await photoDigest(x.data.jpeg)!==x.data.digest)throw Error('invalid-photo');packets.push([file.id,items]);
 }
 for(const id of handles)if(id.startsWith(ns)&&!present.has(id))throw Error('cloud-history-missing');
 const draft=await store.catalog();draft.check([...remote.ops.values()]);
 for(const [file,items] of packets){if(signal?.aborted)throw Error('disconnected');await store.commit(items,{file:ns+file,ack:items.map(x=>ns+x.id)});for(const x of items)ack.add(ns+x.id);}
 if(!uploadChanges)return {received:remote.ops.size,sent:0};
 const local=await store.catalog();let sent=0,pack=[],size=0;
 async function flush(){
  if(!pack.length)return;if(signal?.aborted)throw Error('disconnected');const id=uid();
  const bytes=await encrypt(pack,session,'change',id);if(signal?.aborted)throw Error('disconnected');
  const file=await cloud.put(session.id,id,bytes);
  await store.commit([],{file:ns+file,ack:pack.map(x=>ns+x.id)});sent+=pack.length;pack=[];size=0;
 }
 for(const localOp of local.ops.values()){
  if(ack.has(ns+localOp.id))continue;const x=store.materialize?await store.materialize(localOp):localOp;const length=new TextEncoder().encode(JSON.stringify(x)).length+1;
  if(pack.length>=450||size+length>TARGET_BYTES)await flush();pack.push(x);size+=length;
 }
 await flush();return {received:remote.ops.size,sent};
}
