import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Catalog,op,uid,placeStatus,photoDigest} from '../app/model.mjs';
import {createSearch,normalize} from '../app/search.mjs';
import {newCode,loadCode,encrypt,decrypt} from '../app/secure.mjs';
import {makeBackup,readBackup} from '../app/backup.mjs';
import {drive,grant,appData,userInfo,syncOnce} from '../app/cloud.mjs';
import {validBridge,acceptBridgeEvent} from '../app/auth.mjs';
const room='المكتبة', shelf={room,unit:'وحدة ٢',label:'رف ٤',photo:null};
const book=(key,title='كتاب خاص جدًا')=>({title,shelf:key,author:'أحمد',isbn:'978-١٢٣',position:'يمين',marker:null});
const start=()=>{const shelfId=uid(),bookId=uid(),s=op('shelf',shelfId,shelf),b=op('book',bookId,book(shelfId));return {s,b,shelfId,bookId};};
class Store{
 c=new Catalog(); f=new Set();a=new Set();
 async catalog(){return this.c;}async seen(){return new Set(this.f);}async acked(){return new Set(this.a);}
 async commit(items,{file,ack=[]}={}){this.c.add(items);if(file)this.f.add(file);for(const id of ack)this.a.add(id);}
}
class MockGoogle{
 calls=[];accounts=new Map();objects=new Map(); uploads=[]; pageSize=2;
 add(token,sub,email,verified=true){this.accounts.set(token,{sub,email,email_verified:verified});if(!this.objects.has(sub))this.objects.set(sub,new Map());}
 fetch=async (value,opts)=>{
  const url=new URL(value), path=url.pathname;const auth=this.accounts.get(opts.headers.Authorization.slice(7));this.calls.push({url:url.href,method:opts.method||'GET',account:auth?.sub});
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
  if(!auth)return new Response(null,{status:401});
  if(value===userInfo)return Response.json(auth);
  assert.equal(url.origin,'https://www.googleapis.com');const objects=this.objects.get(auth.sub);
  if(path==='/drive/v3/files'){
   assert.equal(url.searchParams.get('spaces'),'appDataFolder');const name=/name contains '([^']+)'/.exec(url.searchParams.get('q'))[1];
   const all=[...objects.values()].filter(f=>f.name.startsWith(name));const at=+(url.searchParams.get('pageToken')||0), list=all.slice(at,at+this.pageSize);
   return Response.json({files:list.map(({bytes,...meta})=>meta),nextPageToken:at+this.pageSize<all.length?String(at+this.pageSize):undefined,incompleteSearch:this.incomplete||undefined});
  }
  if(path.startsWith('/drive/v3/files/')){assert.equal(url.searchParams.get('alt'),'media');const f=objects.get(decodeURIComponent(path.split('/').pop()));return f?new Response(f.bytes):new Response(null,{status:404});}
  if(path==='/upload/drive/v3/files'){
   assert.equal(opts.method,'POST');assert.equal(url.searchParams.get('uploadType'),'multipart');
   const whole=Buffer.from(await opts.body.arrayBuffer()), boundary=opts.headers['Content-Type'].split('boundary=')[1],parts=whole.toString('latin1').split(`--${boundary}`);
   const m=JSON.parse(parts[1].split('\r\n\r\n')[1]);assert.deepEqual(m.parents,['appDataFolder']);assert.equal(m.mimeType,'application/octet-stream');
   const bytes=Buffer.from(parts[2].slice(parts[2].indexOf('\r\n\r\n')+4,-2),'latin1');assert.equal(bytes.subarray(0,4).toString(),'RAFF');
   assert(!bytes.includes(Buffer.from('كتاب خاص جدًا')));assert(!whole.includes(Buffer.from(auth.email)));
   const f={id:uid(),name:m.name,size:String(bytes.length),bytes};this.uploads.push({account:auth.sub,m,bytes});objects.set(f.id,f);return Response.json({id:f.id});
  }
  throw Error('Unexpected request');
 };
 client(token){return drive({token,until:Date.now()+3600000},{fetcher:this.fetch});}
}
test('copy identity + version-bound markers, including deleted/changed shelf photo',async()=>{
 const c=new Catalog(), {s,b,shelfId,bookId}=start(), p=uid();
 const img=op('photo',p,{jpeg:'AAAA',w:640,h:480,digest:await photoDigest('AAAA')},[],p);const pictured=op('shelf',shelfId,{...shelf,photo:p},[s.id]);
 const located=op('book',bookId,{...b.data,marker:{photo:p,x:.23,y:.72}},[b.id]);const copy=op('book',uid(),b.data);
 c.add([located,pictured,copy,img,b,s]);assert.equal(c.records('book').length,2);assert.equal(placeStatus(c,located.data),'exact');assert.equal(placeStatus(c,copy.data),'unplaced');
 const next=uid();c.add([op('shelf',shelfId,{...shelf,photo:next},[pictured.id])]);assert.equal(placeStatus(c,located.data),'stale');
});
test('concurrent moves and delete/edit remain visible; manual resolution is a new change',()=>{
 const c=new Catalog(),{s,b,bookId}=start();const one=op('book',bookId,{...b.data,position:'مكان أ'},[b.id]),two=op('book',bookId,{...b.data,position:'مكان ب'},[b.id]);
 c.add([two,b,one,s]);assert.equal(c.one('book',bookId),null);assert.equal(c.heads('book',bookId).length,2);
 const win=op('book',bookId,one.data,[two.id,one.id]);c.add([win]);assert.equal(c.one('book',bookId).position,'مكان أ');
 const del=op('book',bookId,null,[win.id]),edit=op('book',bookId,two.data,[win.id]);c.add([del,edit]);assert.equal(c.records('book')[0].conflict,true);
 const resolve=op('book',bookId,null,[del.id,edit.id]);c.add([resolve]);assert.equal(c.records('book').length,0);assert.equal(c.history('book',bookId).length,7);
});
test('forged graph shape is rejected atomically; out-of-order operations are accepted',()=>{
 const c=new Catalog(),{s,b,bookId}=start();c.add([s,b]);
 const a=uid(),z=uid();assert.throws(()=>c.add([op('book',bookId,b.data,[z],a),op('book',bookId,b.data,[a],z)]),/op-cycle/);
 assert.throws(()=>c.add([op('book',bookId,b.data,[s.id])]),/bad-parent/);assert.equal(c.ops.size,2);
 assert.throws(()=>c.add([{...b,data:{...b.data,title:'other'}}]),/op-collision/);
});
test('real WASM search handles Arabic marks/digits, Latin case and 20,000 copies',async()=>{
 const w=await createSearch(await readFile(new URL('../app/search.wasm',import.meta.url)));
 assert.equal(normalize('أَيَّام كــُتب ۱۲٣'),'ايام كتب 123');
 const keys=Array.from({length:20000},(_,i)=>w.encode([i===17701?'طَه حسين: الأيّام':'مؤلف مختلف','Éditions','رف ٢',String(i)]));
 const matches=keys.filter(w.query('الايام editions 2'));assert.equal(matches.length,1);assert.equal(keys.filter(w.query('missing')).length,0);
 assert(w.query('١٧٧٠١')(keys[17701]));assert(!w.query('17701')(keys[17001]));
});
test('backup decrypts with saved code and rejects wrong key and damaged bytes',async()=>{
 const ca=new Catalog();const {s,b}=start();ca.add([s,b]);const code=newCode(), k=await loadCode(code), another=await loadCode(newCode());
 const backup=await makeBackup(ca,k), folded=await readBackup(backup,await loadCode(code));assert.equal(folded.items.length,2);assert(!Buffer.from(await backup.arrayBuffer()).includes(Buffer.from(b.data.title)));
 await assert.rejects(readBackup(backup,another),/invalid-backup/);const raw=new Uint8Array(await backup.arrayBuffer());raw[raw.length-10]^=1;
 await assert.rejects(readBackup(new Blob([raw]),k),{name:'OperationError'});
 const opid=uid();const sealed=await encrypt([b],k,'change',opid);assert.deepEqual(await decrypt(sealed,k,'change',opid),[b]);await assert.rejects(decrypt(sealed,k,'change',uid()));assert.equal(k.key.extractable,false);
});
test('strict OAuth scopes and popup origin + exact window + nonce checks',()=>{
 const g={scope:`openid email ${appData}`,access_token:'synthetic-token',expires_in:3600,token_type:'Bearer'};assert.equal(grant(g).token,'synthetic-token');
 assert.throws(()=>grant({...g,scope:g.scope+' https://www.googleapis.com/auth/drive'}),/wrong-scope/);
 assert.throws(()=>grant({...g,scope:'openid email'}),/wrong-scope/);
 const app='https://catalog.invalid',origin='https://auth.invalid',win={};assert.equal(validBridge(origin+'/auth/',app).origin,origin);
 assert.throws(()=>validBridge(app+'/auth',app),/auth-config/);assert.throws(()=>validBridge('http://auth.invalid',app),/auth-config/);
 const ev={origin,source:win,data:{type:'raff.oauth',state:uid()}};assert(acceptBridgeEvent(ev,origin,win,ev.data.state));assert(!acceptBridgeEvent({...ev,origin:app},origin,win,ev.data.state));assert(!acceptBridgeEvent(ev,origin,{},ev.data.state));assert(!acceptBridgeEvent(ev,origin,win,uid()));
});
test('mock Drive: device A writes, B recovers and edits, no silent overwrite, incremental, third device recovers',async()=>{
 const k=await loadCode(newCode()), api=new MockGoogle(),a=new Store(),b=new Store(),c=new Store();
 for(const token of ['A','B','C'])api.add(token,'A-account','owner@example.test');api.add('wrong','B-account','other@example.test');
 const binding={sub:'A-account',email:'owner@example.test',library:k.id};const pair=(store,token)=>syncOnce({store,cloud:api.client(token),session:k,binding});
 const {s,b:first,bookId,shelfId}=start();await a.commit([s,first]);
 assert.deepEqual(await pair(a,'A'),{received:0,sent:2});assert.deepEqual(await pair(a,'A'),{received:0,sent:0});
 assert.deepEqual(await pair(b,'B'),{received:2,sent:0});assert.equal(b.c.one('book',bookId).title,first.data.title);
 const aa=op('book',bookId,{...first.data,position:'بديل أ'},[first.id]),bb=op('book',bookId,{...first.data,position:'بديل ب'},[first.id]);
 await a.commit([aa,op('book',uid(),book(shelfId,'نسخة إضافية'))]);await b.commit([bb]);
 assert.equal((await pair(a,'A')).sent,2);assert.equal((await pair(b,'B')).sent,1);assert.equal((await pair(a,'A')).sent,0);
 assert.equal(a.c.heads('book',bookId).length,2);assert.equal(b.c.heads('book',bookId).length,2);
 await a.commit([op('book',bookId,bb.data,[aa.id,bb.id])]);assert.equal((await pair(a,'A')).sent,1);assert.equal((await pair(b,'B')).received,1);assert.equal(b.c.one('book',bookId).position,'بديل ب');
 assert.equal((await pair(c,'C')).received,6);assert.equal(c.c.one('book',bookId).position,'بديل ب');assert.equal(api.uploads.length,4);
 const before=api.calls.length;await assert.rejects(pair(a,'wrong'),/wrong-account/);assert.equal(api.calls.length,before+1);assert.equal(api.objects.get('B-account').size,0);
 api.add('unverified','A-account','owner@example.test',false);await assert.rejects(pair(a,'unverified'),/unverified-account/);
 const fakeBearer=drive({token:'A',until:0},{fetcher:api.fetch});await assert.rejects(fakeBearer.account(),/auth-expired/);
});
test('Drive fails closed before uploads when an authenticated pack is damaged or list incomplete',async()=>{
 const k=await loadCode(newCode()), api=new MockGoogle(),a=new Store(),b=new Store();api.add('one','account','owner@example.test');
 const binding={sub:'account',email:'owner@example.test',library:k.id};const pair=store=>syncOnce({store,cloud:api.client('one'),session:k,binding});
 const {s,b:book}=start();await a.commit([s,book]);await pair(a);const f=[...api.objects.get('account').values()][0];f.bytes[f.bytes.length-1]^=3;
 await b.commit([op('shelf',uid(),shelf)]);await assert.rejects(pair(b),{name:'OperationError'});assert.equal(b.c.ops.size,1);assert.equal(api.uploads.length,1);
 api.incomplete=true;await assert.rejects(pair(b),/drive-incomplete/);assert.equal(api.uploads.length,1);
});
test('Drive refuses to claim a complete original sync when an acknowledged pack vanished',async()=>{
 const k=await loadCode(newCode()), api=new MockGoogle(),a=new Store();api.add('one','account','owner@example.test');
 const binding={sub:'account',email:'owner@example.test',library:k.id};const pair=()=>syncOnce({store:a,cloud:api.client('one'),session:k,binding});
 const {s,b}=start();await a.commit([s,b]);await pair();api.objects.get('account').clear();
 await a.commit([op('book',b.key,{...b.data,position:'آخر تعديل'},[b.id])]);
 await assert.rejects(pair(),/cloud-history-missing/);assert.equal(api.uploads.length,1);assert.equal(a.c.one('book',b.key).position,'آخر تعديل');
});
