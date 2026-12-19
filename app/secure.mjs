import {uuid} from './model.mjs';
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const ascii=(bytes)=>Array.from({length:Math.ceil(bytes.length/16384)},(_,i)=>String.fromCharCode(...bytes.subarray(i*16384,(i+1)*16384))).join('');
export const b64=bytes=>btoa(ascii(bytes));
export const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const b64url=bytes=>b64(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const newCode=()=>`RAFF1.${b64url(random(48))}`;
export async function loadCode(value){
 const code=value.trim();if(!/^RAFF1\.[A-Za-z0-9_-]{64}$/.test(code))throw Error('bad-recovery-code');
 const raw=unb64(code.slice(6).replace(/-/g,'+').replace(/_/g,'/'));
 const id=b64url(raw.slice(0,16));
 try{return {id,key:await crypto.subtle.importKey('raw',raw.subarray(16),'AES-GCM',false,['encrypt','decrypt'])};}finally{raw.fill(0);}
}
function aad(context,id,object){
 if(!['backup','change'].includes(context)||!uuid.test(object)||!/^[A-Za-z0-9_-]{22}$/.test(id))throw Error('invalid-envelope');
 return encoder.encode(`raff/v1/${context}/${id}/${object}`);
}
const magic=new Uint8Array([82,65,70,70,1]);
export async function encrypt(value,session,context,object){
 const iv=random(12), plain=encoder.encode(JSON.stringify(value));
 try{const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(context,session.id,object),tagLength:128},session.key,plain));const result=new Uint8Array(magic.length+iv.length+cipher.length);result.set(magic);result.set(iv,magic.length);result.set(cipher,magic.length+iv.length);return result;}finally{plain.fill(0);}
}
export async function decrypt(bytes,session,context,object){
 if(bytes.length<33||magic.some((v,i)=>bytes[i]!==v))throw Error('invalid-envelope');
 const raw=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(5,17),additionalData:aad(context,session.id,object),tagLength:128},session.key,bytes.slice(17)));
 try{return JSON.parse(decoder.decode(raw));}finally{raw.fill(0);}
}
