export function el(tag,props={},...children){const e=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(v===null||v===undefined||v===false)continue;if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='value'||k==='checked')e[k]=v;else e.setAttribute(k,v===true?'':v);}for(const x of children.flat(Infinity))if(x!==null&&x!==undefined&&x!==false)e.append(x instanceof Node?x:document.createTextNode(String(x)));return e;}
const icons={library:['M4 19h16M5 6h3v10H5zM10 4h3v12h-3zM15 7l2.7-1 3.4 9.1-2.8 1z'],shelf:['M4 4h16v16H4zM4 11h16M7 7v2m3-2v2m4 5v3m3-3v3'],search:['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4 4'],plus:['M12 5v14M5 12h14'],shield:['M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10zM9 12l2 2 4-4'],book:['M5 5a2 2 0 0 1 2-2h12v17H7a2 2 0 0 1 0-4h12M5 5v13M9 7h6'],chev:['M14 6l-6 6 6 6'],right:['M9 6l6 6-6 6'],pin:['M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0z M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],camera:['M3 6h4l2-3h6l2 3h4v14H3zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],photo:['M3 4h18v16H3zM3 16l6-6 5 5 2-2 5 5M16 8h.1'],close:['M6 6l12 12M18 6L6 18'],clock:['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 6v6l3 2'],sync:['M20 7v5h-5M4 17v-5h5M4.8 9a8 8 0 0 1 13-4l2.2 3M19.2 15a8 8 0 0 1-13 4L4 16']};
export function icon(name){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','ico');s.setAttribute('aria-hidden','true');for(const d of icons[name]||[]){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);s.append(p);}return s;}
export const button=(label,action,opts={})=>el('button',{type:'button',class:`button ${opts.look||''}`,onclick:action,disabled:opts.disabled,'data-testid':opts.test,'aria-label':opts.aria},opts.icon?icon(opts.icon):null,label);
export const link=(label,href,opts={})=>el('a',{href,class:`button ${opts.look||'secondary'}`,'data-testid':opts.test},opts.icon?icon(opts.icon):null,label);
export const section=(...children)=>el('section',{class:'section'},children);
export const notice=(message,kind='')=>el('p',{class:`notice ${kind}`},message);
export const tag=(str,kind='')=>el('span',{class:`tag ${kind}`},str);
export const titled=(name,desc,extra)=>el('div',{class:'subhead'},extra?el('span',{class:'overline'},extra):null,el('h1',{},name),desc?el('p',{},desc):null);
export function field(label,control,hint){return el('label',{class:'input-group'},el('span',{},label),control,hint?el('small',{class:'subtle'},hint):null);}
export const number=n=>new Intl.NumberFormat('ar-EG').format(n);
export const date=t=>new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeStyle:'short'}).format(t);
export const record=(token,title,meta,href,label='')=>el('div',{class:'record'},el('a',{href},el('span',{class:'record-icon'},icon(token)),el('span',{},el('strong',{},title),meta?el('small',{},meta):null),label?tag(label,'warn'):el('span',{class:'chev'},icon('chev'))));
export function empty(token,title,text,action){return el('div',{class:'empty'},icon(token),el('h2',{},title),el('p',{},text),action||null);}
export const submit=(label,test)=>el('button',{type:'submit',class:'button','data-testid':test},label);
export function picture(photo,mark,options={}){
 const state={mark};const pin=el('span',{class:'pin',hidden:!mark,'aria-hidden':'true'});
 function update(value){state.mark=value;pin.hidden=!value||!img.naturalWidth;if(value){pin.style.left=`${value.x*100}%`;pin.style.top=`${value.y*100}%`;}}
 const img=el('img',{src:photo.jpeg?`data:image/jpeg;base64,${photo.jpeg}`:null,alt:options.alt||'صورة الرف',width:photo.w,height:photo.h,draggable:'false'});
 const box=el('figure',{class:`picture${options.onPick?' interactive':''}`},img,pin);img.addEventListener('load',()=>update(state.mark));update(mark);
 if(options.loadPhoto)options.loadPhoto().then(jpeg=>{if(jpeg)img.src=`data:image/jpeg;base64,${jpeg}`;}).catch(()=>{});
 function pick(x,y){const next={x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};update(next);options.onPick?.(next);}
 if(options.onPick)box.addEventListener('click',ev=>{const r=img.getBoundingClientRect();if(r.width&&r.height&&img.naturalWidth)pick((ev.clientX-r.left)/r.width,(ev.clientY-r.top)/r.height);});
 return {box,pick,update};
}
