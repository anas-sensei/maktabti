import {uid,uuid} from './model.mjs';
import {encrypt,decrypt} from './secure.mjs';
const limit=350_000_000;
export async function makeBackup(catalog,session,load=async x=>x){
 const id=uid(), items=[];let size=300;
 for(const raw of catalog.ops.values()){
  const o=await load(raw);size+=new TextEncoder().encode(JSON.stringify(o)).length+1;
  if(size>limit)throw Error('backup-too-large');items.push(o);
 }
 return new Blob([`RAFFBACKUP1.${session.id}.${id}\n`,await encrypt({at:new Date().toISOString(),items},session,'backup',id)],{type:'application/octet-stream'});
}
export async function readBackup(blob,session){
 if(blob.size>limit||blob.size<90)throw Error('invalid-backup');
 const line=(await blob.slice(0,100).text()).split('\n')[0];
 const [version,id,key,...extra]=line.split('.');if(version!=='RAFFBACKUP1'||session.id!==id||!uuid.test(key)||extra.length)throw Error('invalid-backup');
 const payload=await decrypt(new Uint8Array(await blob.slice(line.length+1).arrayBuffer()),session,'backup',key);
 if(!Array.isArray(payload.items)||typeof payload.at!=='string'||!Number.isFinite(Date.parse(payload.at)))throw Error('invalid-backup');return payload;
}
