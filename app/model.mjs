export const uid=()=>crypto.randomUUID();
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text=(v,n,required=false)=>typeof v==='string' && v.length<=n && (!required||!!v.trim());
const ref=v=>typeof v==='string'&&uuid.test(v);
const coords=v=>Number.isFinite(v)&&v>=0&&v<=1;
const shape=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const marker=m=>m===null||(shape(m,['photo','x','y'])&&ref(m.photo)&&coords(m.x)&&coords(m.y));
export const kinds=['shelf','book','photo'];
export const entity=o=>`${o.kind}:${o.key}`;
export function validate(o,{light=false}={}){
 if(!shape(o,['v','id','kind','key','data','parents','time'])||o.v!==1||!ref(o.id)||!ref(o.key)||!kinds.includes(o.kind)||!Number.isSafeInteger(o.time)||o.time<0||o.time>8640000000000000||!Array.isArray(o.parents)||o.parents.length>1024||new Set(o.parents).size!==o.parents.length||o.parents.some(p=>!ref(p)||p===o.id)) throw Error('invalid-op');
 const d=o.data;
 if(d===null){if(o.kind==='photo')throw Error('invalid-photo');return o;}
 if(!d||typeof d!=='object'||Array.isArray(d))throw Error('invalid-data');
 const valid=o.kind==='book'&&shape(d,['title','author','position','isbn','shelf','marker'])&&text(d.title,300,true)&&text(d.author,160)&&text(d.position,160)&&text(d.isbn,40)&&ref(d.shelf)&&marker(d.marker)
   ||o.kind==='shelf'&&shape(d,['room','unit','label','photo'])&&text(d.room,100,true)&&text(d.unit,100,true)&&text(d.label,100,true)&&(d.photo===null||ref(d.photo))
   ||o.kind==='photo'&&o.parents.length===0&&o.id===o.key&&/^[a-f0-9]{64}$/.test(d.digest||'')&&((light&&shape(d,['w','h','digest']))||(shape(d,['w','h','digest','jpeg'])&&typeof d.jpeg==='string'&&d.jpeg.length<=2400000&&/^[A-Za-z0-9+/]+={0,2}$/.test(d.jpeg)))&&Number.isInteger(d.w)&&d.w>=1&&d.w<=1800&&Number.isInteger(d.h)&&d.h>=1&&d.h<=1800;
 if(!valid)throw Error('invalid-data');return o;
}
export function op(kind,key,data,parents=[],id=uid(),time=Date.now()){return validate({v:1,id,kind,key,data,parents,time});}
function ordered(o){return JSON.stringify([o.v,o.id,o.kind,o.key,o.time,[...o.parents].sort(),o.data&&Object.keys(o.data).filter(k=>k!=='jpeg').sort().map(k=>[k,k==='marker'&&o.data[k]?[o.data[k].photo,o.data[k].x,o.data[k].y]:o.data[k]])]);}
export class Catalog{
 ops=new Map(); groups=new Map(); children=new Map();
 constructor({light=false}={}){this.light=light;}
 // Validate an entire incoming batch against the existing graph before changing state.
 check(items){
  const batch=new Map();for(const o of items){validate(o,{light:this.light});const known=batch.get(o.id)||this.ops.get(o.id);if(known&&ordered(known)!==ordered(o))throw Error('op-collision');if(!this.ops.has(o.id))batch.set(o.id,o);}
  const get=id=>batch.get(id)||this.ops.get(id);
  for(const o of batch.values()){
   for(const p of o.parents){const parent=get(p);if(parent&&entity(parent)!==entity(o))throw Error('bad-parent');}
   for(const child of this.children.get(o.id)||[]){if(entity(get(child))!==entity(o))throw Error('bad-parent');}
  }
  // Existing graph is acyclic. Walk new parent edges and any paths connected through existing nodes.
  const safe=new Set(), checkExisting=[...batch.keys()].some(id=>this.children.has(id));
  for(const root of batch.keys()){
   const path=new Set(), stack=[[root,false]];
   while(stack.length){const [id,exit]=stack.pop();if(exit){path.delete(id);safe.add(id);continue;}if(safe.has(id)||!get(id)||!checkExisting&&!batch.has(id))continue;if(path.has(id))throw Error('op-cycle');path.add(id);stack.push([id,true]);for(const p of get(id).parents)stack.push([p,false]);}
  }
  return [...batch.values()];
 }
 add(items){for(const o of this.check(items))this.apply(o);}
 apply(o){
  this.ops.set(o.id,o);const name=entity(o);let g=this.groups.get(name);if(!g)this.groups.set(name,g={heads:new Set(),ids:[]});g.ids.push(o.id);
  if(!this.children.has(o.id))g.heads.add(o.id);
  for(const p of o.parents){g.heads.delete(p);let c=this.children.get(p);if(!c)this.children.set(p,c=new Set());c.add(o.id);}
 }
 heads(kind,key){return [...(this.groups.get(`${kind}:${key}`)?.heads||[])].sort().map(id=>this.ops.get(id));}
 history(kind,key){return (this.groups.get(`${kind}:${key}`)?.ids||[]).map(id=>this.ops.get(id)).sort((a,b)=>b.time-a.time||a.id.localeCompare(b.id));}
 records(kind,{deleted=false}={}){const rows=[];for(const [name,g] of this.groups){if(!name.startsWith(`${kind}:`))continue;const key=name.slice(kind.length+1);const heads=[...g.heads].sort().map(id=>this.ops.get(id));if(heads.length&&(deleted||heads.some(h=>h.data)))rows.push({key,heads,current:heads.length===1?heads[0].data:null,conflict:heads.length>1});}return rows;}
 one(kind,key){const h=this.heads(kind,key);return h.length===1?h[0].data:null;}
}
export function placeStatus(c,book){
 const hs=c.heads('shelf',book.shelf);if(hs.length!==1||!hs[0].data)return 'shelf-missing';
 const s=hs[0].data;
 if(!s.photo)return 'no-photo';
 if(!book.marker)return 'unplaced';
 return book.marker.photo===s.photo&&c.one('photo',s.photo)?'exact':'stale';
}
export const pathOf=s=>s?`${s.room}  /  ${s.unit}  /  ${s.label}`:'';

export async function photoDigest(jpeg){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(jpeg));return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');}
