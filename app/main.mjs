import {openStore} from './db.mjs';
import {uid,uuid,op,pathOf,placeStatus} from './model.mjs';
import {createSearch} from './search.mjs';
import {photoOf} from './photo.mjs';
import {newCode,loadCode,decrypt} from './secure.mjs';
import {makeBackup,readBackup} from './backup.mjs';
import {drive,matching,syncOnce} from './cloud.mjs';
import {authorize} from './auth.mjs';
import {bridgeUrl} from './config.mjs';
import {el,icon,button,link,section,notice,tag,titled,field,number,date,record,empty,submit,picture} from './ui.mjs';
const $=q=>document.querySelector(q),view=$('#view'),modal=$('#modal');
modal.addEventListener('close',()=>{if(!modal.open)modal.replaceChildren();});
const ar=new Intl.Collator('ar',{numeric:true,sensitivity:'base'});
const errors={
 'backup-too-large':'النسخة أكبر من حد الاسترجاع. لم يتعمل ملف لا يمكن فتحه.', 'bad-recovery-code':'مفتاح الاسترجاع مش بالشكل المتوقع. راجع المفتاح كاملًا.', 'invalid-image':'الصورة ما اتقرتش. جرّب صورة JPEG أو PNG أصغر.',
 'invalid-backup':'الملف مش نسخة مكتبتي صالحة للمفتاح ده.', 'invalid-envelope':'الملف المشفّر غير صالح.', 'wrong-account':'المزامنة متوقفة. الحساب أو مفتاح الاسترجاع مختلف عن الربط السابق.',
 'join-empty':'ما لقيناش نسخة بالمفتاح ده في الحساب المحدد. ما اترفعش شيء.', 'wrong-scope':'Google ما وافقش على الصلاحيات المطلوبة فقط. لم يُرفع شيء.', 'auth-expired':'انتهت صلاحية ربط Google. جدّد الجلسة عشان المزامنة ترجع.',
 'drive-denied':'Google رفض الوصول للمساحة الخاصة بالتطبيق.', 'drive-unavailable':'Google Drive مش متاح دلوقتي.', 'drive-quota':'Google Drive طلب الانتظار. جرّب تاني بعد شوية.',
 'unverified-account':'ما قدرناش نثبت بريد حساب Google.', 'auth-config':'ربط Google مش متجهّز في النسخة دي.', 'OAuth':'اختيار الحساب ما اكتملش.', 'oauth-refused':'الموافقة على Google ما اكتملتش.',
 'popup-blocked':'المتصفح منع نافذة Google. اسمح بالنوافذ المنبثقة وجرب تاني.', 'oauth-closed':'نافذة Google اتقفلت قبل الربط.', 'auth-timeout':'انتهى وقت اختيار الحساب.',
 'invalid-op':'ما قدرناش نقبل سجل غير صالح.', 'invalid-data':'راجع البيانات المطلوبة وما تتجاوزش طول الحقول.', 'invalid-photo':'حجم الصورة أكبر من المسموح.', 'storage-busy':'جهازك بيحفظ تغييرات تانية. جرّب تاني.',
 'photo-missing':'الصورة مش موجودة على الجهاز. النسخ اتوقف عشان ما يطلعش ملف ناقص.', 'cloud-history-missing':'ملفات مزامنة كانت موجودة في Drive واختفت. الرفع متوقف. احتفظ بنسخة مشفّرة من جهازك.', 'drive-incomplete':'Google لم يرجع قائمة كاملة. الرفع متوقف.', 'invalid-cloud-file':'في ملف غير متوقع في Drive. الرفع متوقف.', 'invalid-cloud-data':'في بيانات غير صالحة في Drive. الرفع متوقف.',
 'op-collision':'في نسختين متعارضتين من نفس التغيير. العملية وقفت لحماية بياناتك.', 'bad-parent':'التغييرات غير سليمة. العملية وقفت لحماية بياناتك.', 'op-cycle':'التغييرات غير سليمة. العملية وقفت لحماية بياناتك.'};
function explain(e){if(e?.name==='OperationError')return 'فك التشفير فشل. المفتاح مختلف أو الملف فيه مشكلة.';if(e?.name==='QuotaExceededError')return 'مساحة التخزين على الجهاز خلصت. لم يتم الحفظ.';if(e?.name==='AbortError'||e?.message==='storage-aborted')return 'العملية ما اكتملتش. البيانات السابقة محفوظة.';return errors[e?.message]||'العملية ما اكتملتش. جرّب تاني.';}
let store,cat,search,index=[], query='', page=0, listenRefresh=Promise.resolve(),pendingInstall=null,ready=false;
let key=null,binding=null,live=null,syncTimer=null,settingsBusy=false,lastSync='',syncError='',updateWaiting=false, offlineComplete=false, storagePersistent=false, stopReason='', cloudBackoff=0;
const route=()=>{const [name,id]=location.hash.slice(1).split('/');return [name||'catalog',uuid.test(id||'')?id:null];};
function notify(text,isError=false){const n=$('#toast');n.hidden=false;n.textContent=text;n.classList.toggle('error',isError);clearTimeout(notify.t);notify.t=setTimeout(()=>n.hidden=true,4400);}
function navigate(h){if(location.hash===h)render();else location.hash=h;}
function throwToast(e){notify(explain(e),true);}
function guarded(fn){return async ev=>{ev.preventDefault();const b=ev.submitter||ev.currentTarget;if(b instanceof HTMLButtonElement){if(b.disabled)return;b.disabled=true;}try{await fn(ev);}catch(e){throwToast(e);}finally{if(b instanceof HTMLButtonElement)b.disabled=false;}};}
function confirmAction(title,desc,ok,action){dialog(title,[el('p',{},desc)],ok,action);}
function dialog(title,contents,ok,action){
 if(modal.open)modal.close();
 const form=el('form',{class:'stack',onsubmit:guarded(async()=>{await action();if(modal.open)modal.close();})},el('h2',{id:'modal-title'},title),contents,el('div',{class:'actions'},submit(ok),button('رجوع',()=>modal.close(),{look:'secondary'})));
 modal.replaceChildren(form);modal.showModal();
}
const privateText=()=>live?'تم تأكيد حساب المزامنة':!navigator.onLine?'بدون إنترنت':'محلي على جهازك';
const shelfPath=b=>{const h=cat.heads('shelf',b.shelf);return pathOf(h.length===1?h[0].data:null)||(h.length>1?'مكان الرف عليه تعارض':'الرف غير متاح');};
const copyLine=b=>[b.author,shelfPath(b),b.position].filter(Boolean).join(' · ');
const top=()=>{$('#local-state').textContent=privateText();};
function reindex(){
 index=cat.records('book').map(r=>{
  const visible=r.heads.map(x=>x.data).filter(Boolean),b=visible[0];
  const title=b.title, meta=r.conflict?'اختار النسخة الصح قبل عرض المكان':copyLine(b);
  return {...r,title,meta,keys:visible.map(b=>search.encode([b.title,b.author,b.isbn,b.position,shelfPath(b),b.isbn.replace(/[^\p{Number}x]/giu,'')]))};
 }).sort((a,b)=>ar.compare(a.title,b.title)||a.key.localeCompare(b.key));
}
function refreshViews({force=false}={}){
 listenRefresh=listenRefresh.catch(()=>{}).then(async()=>{cat=await store.catalog();reindex();if(force||!['new','edit','shelf-new','shelf-edit'].includes(route()[0]))render();});return listenRefresh;
}
async function commit(ops){await store.commit(ops);cat=await store.catalog();reindex();queueSync(1500);}
const chooseShelf=()=>cat.records('shelf').filter(r=>r.current).sort((a,b)=>ar.compare(pathOf(a.current),pathOf(b.current)));
const shelfBack=id=>`#shelf/${id}`;
function nav(name){
 const current=['shelves','shelf','shelf-edit','shelf-new'].includes(name)?'shelves':name==='settings'?'settings':'catalog';
 $('#nav').replaceChildren(...[['catalog','المكتبة','library'],['shelves','الرفوف','shelf'],['settings','الخصوصية والنسخ','shield']].map(([v,label,g])=>el('a',{href:'#'+v,class:'tab','aria-current':current===v?'page':null},icon(g),label)));
}
function render(){
 if(!ready)return;
 const [r,id]=route();nav(r);top();
 const renderers={catalog:showCatalog,shelves:showShelves,shelf:()=>showShelf(id),book:()=>showBook(id),new:()=>bookForm(null,id),edit:()=>bookForm(id), 'shelf-new':()=>shelfForm(null),'shelf-edit':()=>shelfForm(id),settings:showSettings,history:()=>showHistory('book',id),'shelf-history':()=>showHistory('shelf',id)};
 view.replaceChildren(...(renderers[r]||showCatalog)());view.removeAttribute('aria-busy');
}
function showCatalog(){
 const shelves=cat.records('shelf').filter(r=>r.current).length;
 const results=el('div',{id:'results'}), count=el('p',{class:'stats',role:'status','aria-live':'polite'});
 const input=el('input',{id:'search',type:'search',value:query,autocomplete:'off',maxlength:200,placeholder:'العنوان، المؤلف أو مكان الرف…','data-testid':'search'});
 const clear=button('',()=>{input.value=query='';page=0;draw();input.focus();},{look:'secondary icon-only',icon:'close',aria:'امسح البحث'});
 const draw=()=>{
  clear.hidden=!query;
  const match=search.query(query),found=query.trim()?index.filter(r=>r.keys.some(match)):index, size=35,pages=Math.max(1,Math.ceil(found.length/size));page=Math.min(page,pages-1);
  count.replaceChildren(el('b',{},number(index.length),' نسخة'), ' في ',el('b',{},number(shelves),' رف'),query.trim()?` · ${number(found.length)} نتيجة`:'');
  if(!found.length){results.replaceChildren(section(query.trim()?empty('search','مفيش نتيجة مطابقة','جرّب اسم أقصر أو ابحث باسم المؤلف أو رقم الرف.'):empty('book','مكتبتك لسه فاضية','ضيف رف، وخد صورة ليه، وبعدها سجّل كتب الرف واحد ورا التاني.',link(shelves?'إضافة نسخة':'إضافة رف',shelves?'#new':'#shelf-new',{look:'',icon:'plus'}))));return;}
  const visible=found.slice(page*size,(page+1)*size), list=el('section',{class:'section collection','aria-label':'نسخ الكتب'},el('div',{class:'collection-head'},query.trim()?'نتائج البحث':'نسخ الكتب'),visible.map(r=>record('book',r.title,r.meta,`#book/${r.key}`,r.conflict?'تعارض':'')));
  const pager=pages>1?el('div',{class:'actions pager'},button('السابق',()=>{page--;draw();},{look:'secondary',disabled:page===0}),el('span',{class:'subtle'},`صفحة ${number(page+1)} من ${number(pages)}`),button('التالي',()=>{page++;draw();},{look:'secondary',disabled:page+1===pages})):null;
  results.replaceChildren(list);if(pager)results.append(pager);
 };
 input.addEventListener('input',()=>{query=input.value;page=0;draw();});draw();
 const hero=el('section',{class:'hero'},el('div',{class:'pattern','aria-hidden':'true'}),el('span',{class:'kicker'},'فهرس شخصي • على جهازك'),el('h1',{},'مكتبتي'),el('p',{},'سجّل كل نسخة في مكانها، ووصل للكتاب على صورة الرف.'),link(shelves?'إضافة نسخة':'إضافة أول رف',shelves?'#new':'#shelf-new',{look:'',icon:'plus',test:'primary-add'}));
 return [hero,el('section',{class:'section search-card'},el('label',{for:'search',class:'search-label'},'ابحث في المكتبة'),el('div',{class:'search-field'},icon('search'),input,clear),count),results];
}
function showShelves(){
 const rows=cat.records('shelf').sort((a,b)=>ar.compare(pathOf(a.heads.find(h=>h.data)?.data),pathOf(b.heads.find(h=>h.data)?.data)));
 const books=cat.records('book'), counts=new Map();
 for(const b of books)if(b.current)counts.set(b.current.shelf,(counts.get(b.current.shelf)||0)+1);
 const cards=rows.map(r=>{const s=r.heads.find(h=>h.data).data;return el('section',{class:'section shelf-card'},el('div',{class:'row between'},el('span',{class:'record-icon'},icon('shelf')),r.conflict?tag('تعارض','warn'):tag(`${number(counts.get(r.key)||0)} نسخة`)),el('h2',{},s.label),el('p',{class:'subtle'},`${s.room} / ${s.unit}`),el('div',{class:'actions'},link('افتح الرف',shelfBack(r.key)),r.current?link('سجّل كتب الرف',`#new/${r.key}`,{look:'weak',icon:'plus'}):null));});
 return [el('div',{class:'row between'},titled('الرفوف','كل رف ليه اسم ومكان وصورة اختيارية.','تنظيم المكتبة'),link('إضافة رف','#shelf-new',{look:'',icon:'plus'})),rows.length?el('div',{class:'shelf-grid'},cards):section(empty('shelf','مافيش رفوف لسه','ابدأ بمكان واحد: الغرفة، الوحدة، واسم الرف.'))];
}
const photoFrame=(p,id,mark,opts={})=>picture(p,mark,{...opts,loadPhoto:p.jpeg?null:()=>store.photo(id)});
function missing(kind){return [section(empty(kind,'العنصر مش متاح','ارجع للقائمة واختار عنصر تاني.',link('رجوع',kind==='shelf'?'#shelves':'#catalog')))];}
function showShelf(id){
 const hs=cat.heads('shelf',id);if(!hs.length)return missing('shelf');if(hs.length>1)return conflict('shelf',id,hs);
 const s=hs[0].data;
 if(!s)return missing('shelf');
 const p=s.photo?cat.one('photo',s.photo):null, b=cat.records('book').filter(r=>r.heads.some(h=>h.data?.shelf===id));
 const invalid=guarded(()=>confirmAction('الرف اتغيّر؟','هنشيل الصورة الحالية من عرض المكان. لازم تحدّد العلامات تاني بعد ما تضيف صورة جديدة. الصورة القديمة هتفضل في سجل التغييرات.','اعتبر الصورة قديمة',async()=>{
  await commit([op('shelf',id,{...s,photo:null},[hs[0].id])]);render();notify('الصورة القديمة والعلامات مش هتظهر كمكان حالي.');
 }));
 const pictureBlock=section(el('h2',{},'صورة الرف'),p?photoFrame(p,s.photo,null).box:notice(s.photo?'الصورة مش على الجهاز لسه.':'مافيش صورة حالية للرف.'),el('div',{class:'actions'},link(p?'تعديل الرف أو استبدال الصورة':'إضافة صورة / تعديل الرف',`#shelf-edit/${id}`,{icon:'camera'}),s.photo?button('ترتيب الرف اتغيّر',invalid,{look:'secondary'}):null));
 return [link('كل الرفوف','#shelves',{icon:'right'}),el('div',{class:'subhead'},titled(s.label,`${s.room} / ${s.unit}`,'رف في المكتبة')),el('div',{class:'actions subhead'},link('سجّل كتب الرف',`#new/${id}`,{look:'',icon:'plus'}),link('سجل التغييرات',`#shelf-history/${id}`,{icon:'clock'})),pictureBlock,section(el('h2',{},`${number(b.length)} نسخة على الرف`),b.length?el('div',{class:'collection'},b.slice(0,50).map(r=>{const d=r.heads.find(h=>h.data?.shelf===id).data;return record('book',d.title,d.author,`#book/${r.key}`,r.conflict?'تعارض':'');}),b.length>50?notice('القائمة تعرض أول ٥٠ نسخة. ابحث باسم الرف للوصول للباقي.'):null):el('p',{class:'subtle'},'مافيش كتب متسجلة على الرف ده.'))];
}
function titleInput(name,value='',max=100,placeholder='',required=false){return el('input',{name,id:name,type:'text',value,maxlength:max,placeholder,required,dir:'auto',autocomplete:'off','data-testid':name});}
function fileControl(label,id,accept,onfile,{camera=false}={}){
 const i=el('input',{class:'photo-input',id,type:'file',accept,capture:camera?'environment':null,'data-testid':id,onchange:ev=>{const file=ev.currentTarget.files[0];ev.currentTarget.value='';if(file)onfile(file);}});
 return el('label',{class:'button secondary inline-file',for:id},icon(camera?'camera':'photo'),label,i);
}
function shelfForm(id){
 const heads=id?cat.heads('shelf',id):[], before=heads.length===1?heads[0].data:null;
 if(id&&!before)return missing('shelf');
 let replacement=null,pending=false;
 const room=titleInput('room',before?.room,100,'مثال: غرفة المكتب',true),unit=titleInput('unit',before?.unit,100,'مثال: المكتبة الكبيرة',true),label=titleInput('shelf-label',before?.label,100,'مثال: الرف التاني',true);
 const photo=el('div',{});const savedPhoto=before?.photo?cat.one('photo',before.photo):null;
 const draw=()=>photo.replaceChildren(...[replacement||savedPhoto?photoFrame(replacement||savedPhoto,before?.photo,null).box:notice('ضيف صورة دلوقتي أو ارجع لها بعدين. لو رفعت صورة جديدة، علامات الكتب القديمة مش هتظهر عليها.'),replacement?notice('الصورة الجديدة هتتحفظ مع الرف. العلامات القديمة هتحتاج تحديد من جديد.'):null].filter(Boolean));
 const add=async f=>{if(pending)return;pending=true;try{replacement=await photoOf(f);draw();}catch(e){throwToast(e);}finally{pending=false;}};draw();
 const form=el('form',{class:'stack',onsubmit:guarded(async()=>{
  if(pending){notify('استنى تجهيز الصورة.',true);return;}
  const ops=[],key=id||uid();let p=before?.photo||null;if(replacement){p=uid();ops.push(op('photo',p,replacement,[],p));}
  ops.push(op('shelf',key,{room:room.value.trim(),unit:unit.value.trim(),label:label.value.trim(),photo:p},heads.map(h=>h.id)));await commit(ops);navigate(shelfBack(key));notify('الرف اتحفظ على جهازك.');
 })},section(el('div',{class:'form-grid'},field('الغرفة أو المكان',room),el('div',{class:'field-2'},field('الوحدة',unit),field('اسم الرف',label)))),section(el('h2',{},'صورة الرف'),photo,el('div',{class:'actions'},fileControl('الكاميرا','shelf-camera','image/*',add,{camera:true}),fileControl('اختار صورة','shelf-photo','image/*',add))),el('div',{class:'actions'},submit('احفظ الرف','save-shelf'),link('إلغاء',id?shelfBack(id):'#shelves')));
 return [titled(id?'تعديل الرف':'إضافة رف','سمّي مكانه بحيث تقدر توصله بسهولة.','الرفوف'),form];
}
function bookForm(id,suggested){
 const heads=id?cat.heads('book',id):[],before=heads.length===1?heads[0].data:null;
 if(id&&!before)return missing('book');
 const choices=chooseShelf();if(!choices.length)return [titled('إضافة نسخة','ابدأ بإضافة الرف اللي فيه الكتاب.'),section(link('إضافة رف','#shelf-new',{look:'',icon:'plus'}))];
 let initial=before?.shelf||suggested||choices[0].key;
 if(!choices.some(r=>r.key===initial))initial='';
 const shelf=el('select',{name:'shelf',id:'book-shelf',required:true,'data-testid':'book-shelf'},el('option',{value:'',disabled:true},'اختار الرف'),choices.map(x=>el('option',{value:x.key},pathOf(x.current))));shelf.value=initial;
 const title=titleInput('title',before?.title,300,'مثال: الأيام',true),author=titleInput('author',before?.author,160,'مثال: طه حسين'),isbn=titleInput('isbn',before?.isbn,40,'اختياري'),position=titleInput('position',before?.position,160,'مثال: تالت كتاب من اليمين');
 let mark=before?.marker||null, selectedShelf=initial;
 const spot=el('div',{});const repeat=el('input',{type:'checkbox',checked:!id,'data-testid':'repeat'});
 function draw(){
  const s=cat.one('shelf',shelf.value), p=s?.photo?cat.one('photo',s.photo):null;
  if(!p){spot.replaceChildren(notice(!s?'اختار الرف الأول.':'مافيش صورة حالية للرف. تقدر تسجّل وصف المكان وتحدد النقطة بعدين.'));return;}
  const usable=mark?.photo===s.photo?mark:null;
  const changed=mark&&!usable;
  const sx=el('input',{type:'range',value:Math.round((usable?.x??.5)*1000),min:0,max:1000,dir:'ltr','aria-label':'مكان العلامة أفقيًا'}), sy=el('input',{type:'range',value:Math.round((usable?.y??.5)*1000),min:0,max:1000,dir:'ltr','aria-label':'مكان العلامة رأسيًا'});
  const note=el('p',{class:'figure-label',role:'status'},usable?'العلامة متسجلة على الصورة الحالية.':'اضغط على الكتاب في الصورة عشان تحط العلامة.');
  const frame=photoFrame(p,s.photo,usable,{onPick:xy=>{mark={...xy,photo:s.photo};sx.value=Math.round(xy.x*1000);sy.value=Math.round(xy.y*1000);note.textContent='العلامة متحددة على الصورة.';}});
  sx.addEventListener('input',()=>frame.pick(+sx.value/1000,+sy.value/1000));sy.addEventListener('input',()=>frame.pick(+sx.value/1000,+sy.value/1000));
  // Range controls also offer a keyboard/touch alternative to pressing the image.
  spot.replaceChildren(...[changed?notice('العلامة القديمة على صورة مختلفة. اختار نقطة على الصورة الحالية أو سيبها من غير علامة.','warning'):null,frame.box,note,el('details',{},el('summary',{class:'subtle'},'حرّك العلامة بالتحكمات'),el('div',{class:'field-2'},field('أفقيًا (من اليسار)',sx),field('رأسيًا (من فوق)',sy))),el('div',{class:'actions'},button('امسح العلامة',()=>{mark=null;draw();},{look:'secondary'}))].filter(Boolean));
 }
 shelf.addEventListener('change',()=>{if(selectedShelf!==shelf.value){mark=null;selectedShelf=shelf.value;}draw();});draw();
 const form=el('form',{class:'stack',onsubmit:guarded(async()=>{
  const s=cat.one('shelf',shelf.value);if(!s){notify('الرف اتغيّر. اختار رف متاح.',true);return;}
  const key=id||uid();const data={title:title.value.trim(),author:author.value.trim(),isbn:isbn.value.trim(),position:position.value.trim(),shelf:shelf.value,marker:mark};
  await commit([op('book',key,data,heads.map(x=>x.id))]);
  if(!id&&repeat.checked){title.value='';author.value='';isbn.value='';position.value='';mark=null;draw();title.focus();notify('النسخة اتحفظت. الرف لسه مختار.');}
  else{navigate(`#book/${key}`);notify('النسخة اتحفظت على جهازك.');}
 })},section(el('div',{class:'form-grid'},field('عنوان الكتاب',title),el('div',{class:'field-2'},field('المؤلف',author),field('رقم ISBN',isbn)),field('الرف',shelf),field('وصف مكان النسخة',position,'اختياري. الوصف يفضل ظاهر حتى لو صورة الرف قديمة.'))),section(el('h2',{},'علامة مكان الكتاب'),spot),!id?el('label',{class:'check'},repeat,'بعد الحفظ، سجّل نسخة تانية على نفس الرف'):null,el('div',{class:'actions'},submit('احفظ النسخة','save-book'),link('إلغاء',id?`#book/${id}`:suggested?shelfBack(suggested):'#catalog')));
 return [titled(id?'تعديل نسخة':'إضافة نسخة','كل نسخة بسجل ومكان مستقلين.','كتب المكتبة'),form];
}
function showBook(id){
 const hs=cat.heads('book',id);if(!hs.length)return missing('book');if(hs.length>1)return conflict('book',id,hs);
 const b=hs[0].data;if(!b)return [titled('النسخة محذوفة'),section(el('p',{},'تقدر تطلع على النسخ القديمة وتسترجع واحدة من سجل التغييرات.'),link('سجل التغييرات',`#history/${id}`,{icon:'clock'}))];
 const s=cat.one('shelf',b.shelf),p=s?.photo?cat.one('photo',s.photo):null, status=placeStatus(cat,b);
 const messages={
  exact:'العلامة اللي حطّيتها على الصورة الحالية.',
  unplaced:'مكان النسخة على الصورة مش متحدد. تقدر تحط علامة من تعديل النسخة.',
  stale:'العلامة القديمة أو الصورة مش متاحة على الصورة الحالية. هنخفي العلامة لحد ما تحدد مكانها من جديد.',
  'no-photo':'مافيش صورة حالية للرف. لو ترتيب الرف اتغيّر، حط علامة جديدة بعد إضافة الصورة.',
  'shelf-missing':'الرف مش متاح أو عليه تعارض. راجع الرف قبل ما تعتمد على المكان.'};
 const changed=status==='stale'||status==='shelf-missing'||status==='no-photo'&&b.marker;
 return [link('رجوع للمكتبة','#catalog',{icon:'right'}),titled(b.title,[b.author,b.isbn].filter(Boolean).join(' · '),'نسخة في المكتبة'),el('div',{class:'actions subhead'},link('تعديل النسخة',`#edit/${id}`,{look:'',icon:'pin'}),link('سجل التغييرات',`#history/${id}`,{icon:'clock'})),el('div',{class:'two-col'},section(el('h2',{},'مكان النسخة'),el('p',{class:'path-label'},icon('shelf'),el('strong',{},shelfPath(b))),b.position?el('p',{},b.position):el('p',{class:'subtle'},'مفيش وصف مكتوب للمكان.'),el('div',{class:'actions'},link('افتح الرف',shelfBack(b.shelf)),status==='exact'?tag('المكان متحدد'):changed?tag('المكان يحتاج مراجعة','warn'):null)),section(el('h2',{},'صورة الرف'),p?photoFrame(p,s?.photo,status==='exact'?b.marker:null).box:null,notice(messages[status],changed?'warning':''))),section(el('div',{class:'row between'},el('p',{class:'subtle'},'الحذف بيتسجل. تقدر تسترجع نسخة سابقة من السجل.'),button('احذف النسخة',()=>confirmAction('احذف النسخة؟',`النسخة «${b.title}» مش هتظهر في البحث بعد الحذف. تقدر ترجعها من سجل التغييرات.`,'احذف النسخة',async()=>{await commit([op('book',id,null,[hs[0].id])]);navigate(`#history/${id}`);notify('اتحذفت من الفهرس.');}),{look:'danger'})))];
}
function versionLabel(kind,h){if(!h.data)return 'نسخة محذوفة';const d=h.data;return kind==='shelf'?pathOf(d):d.title;}
function versionDetail(kind,h){if(!h.data)return '';const d=h.data;return kind==='book'?copyLine(d):d.photo?'النسخة دي مرتبطة بصورة رف.':'مفيش صورة في النسخة دي.';}
function conflict(kind,id,heads){
 const choose=h=>confirmAction('اعتمد التغيير ده؟','هنضيف قرارك في السجل. التغييرات التانية تفضل متاحة في سجل التغييرات.','اعتمد التغيير',async()=>{
  const now=cat.heads(kind,id);if(now.map(x=>x.id).join()!==heads.map(x=>x.id).join()){notify('وصل تعديل جديد. اختار من النسخ الحالية.',true);render();return;}
  await commit([op(kind,id,h.data,heads.map(x=>x.id))]);render();notify('اتحل التعارض واتحفظ اختيارك.');
 });
 return [titled('تغييرات متعارضة','أكتر من جهاز عدّل نفس السجل. اختار النسخة الصح؛ التطبيق مش هيختار بدل منك.','مراجعة مطلوبة'),section(heads.map((h,i)=>{
  const bk=kind==='book'?h.data:null,s=kind==='shelf'?h.data:bk&&cat.one('shelf',bk.shelf);const p=s?.photo&&cat.one('photo',s.photo);const mark=bk&&placeStatus(cat,bk)==='exact'?bk.marker:null;
  return el('article',{class:'version'},el('div',{class:'row between'},tag(`تغيير ${number(i+1)}`),el('time',{class:'subtle'},date(h.time))),el('h3',{},versionLabel(kind,h)),el('p',{},versionDetail(kind,h)),p?photoFrame(p,s.photo,mark).box:null,button('اختار التغيير ده',()=>choose(h),{look:'secondary'}));
 })),link('سجل التغييرات',`#${kind==='book'?'history':'shelf-history'}/${id}`,{icon:'clock'})];
}
function showHistory(kind,id){
 const history=cat.history(kind,id);if(!history.length)return missing(kind);
 const heads=cat.heads(kind,id), active=new Set(heads.map(h=>h.id));
 return [link('رجوع للسجل',`#${kind}/${id}`,{icon:'right'}),titled('سجل التغييرات','لو استرجعت تغيير قديم، التطبيق يسجّله كتعديل جديد ويحفظ الباقي في السجل.','الاسترجاع'),section(history.slice(0,100).map(h=>el('article',{class:'version'},el('div',{class:'row between'},el('time',{class:'subtle'},date(h.time)),active.has(h.id)?tag(heads.length>1?'طرف في تعارض':'الحالي'):null),el('h3',{},versionLabel(kind,h)),el('p',{},versionDetail(kind,h)),!active.has(h.id)&&heads.length===1?button('استرجع النسخة دي',()=>confirmAction('استرجع التغيير ده؟','النسخة دي هتبقى التغيير الحالي، والتعديل اللي موجود دلوقتي هيفضل في السجل.','استرجع',async()=>{
  if(cat.heads(kind,id).map(x=>x.id).join()!==heads.map(x=>x.id).join()){notify('السجل اتغيّر. راجع التغييرات الحالية.',true);render();return;}
  await commit([op(kind,id,h.data,heads.map(x=>x.id))]);navigate(`#${kind}/${id}`);notify('التغيير القديم اتحفظ كنسخة حالية.');
 }),{look:'secondary'}):null)),history.length>100?notice('معروض أحدث ١٠٠ تغيير. النسخة المشفّرة تشمل السجل الكامل.'):null)];
}
function download(blob,name){const url=URL.createObjectURL(blob);const a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function inputKey(){
 const fieldEl=el('input',{type:'password',id:'recovery-key',required:true,minlength:70,maxlength:70,autocomplete:'off',spellcheck:'false',dir:'ltr','data-testid':'recovery-key'});
 dialog('افتح مفتاح الاسترجاع',[el('p',{},'حط المفتاح اللي حفظته قبل كده. هيفضل متاح لمدة الجلسة دي بس، ومش هيتبعت لأي مكان.'),field('المفتاح',fieldEl)],'افتح المفتاح',async()=>{
  const candidate=await loadCode(fieldEl.value);if(binding&&candidate.id!==binding.library)throw Error('wrong-account');key=candidate;fieldEl.value='';if(live?.key!==key&&live)disconnect('المفتاح اتفتح من جديد. جدّد موافقة Google لتشغيل المزامنة.');render();notify('المفتاح جاهز في الجلسة.');
 });
}
function createKey(){
 const value=newCode(), confirm=el('input',{type:'checkbox',required:true,'data-testid':'key-saved'});
 const code=el('code',{class:'recovery-display','data-testid':'generated-key'},value);
 dialog('احفظ مفتاح الاسترجاع',[
  notice('اللي معاه المفتاح وملف النسخة يقدر يفتحها. احتفظ بالمفتاح في مدير كلمات مرور أو مكان آمن خارج الموبايل. لو ضاع، التطبيق مش هيقدر يفك النسخ القديمة.','warning'),code,
  button('نزّل المفتاح كملف نصي',()=>download(new Blob([`${value}\n`],{type:'text/plain'}),'raff-recovery-key.txt'),{look:'secondary'}),el('label',{class:'check'},confirm,'حفظت المفتاح في مكان مستقل وآمن')],
 'استخدم المفتاح',async()=>{if(binding)throw Error('wrong-account');key=await loadCode(value);code.textContent='';render();notify('المفتاح جاهز في الجلسة.');});
}
async function backupOut(){
 if(!key){inputKey();return;}
 const b=await makeBackup(cat,key,x=>store.materialize(x));const stamp=new Date().toISOString().slice(0,10);download(b,`raff-backup-${stamp}.raff`);notify('النسخة المشفّرة اتجهزت للتنزيل. احتفظ بيها خارج الجهاز.');
}
async function backupIn(file){
 if(!key){notify('افتح مفتاح الاسترجاع الأول وبعدها اختار الملف.',true);return;}
 try{
  const data=await readBackup(file,key);const next=cat.check(data.items);
  const text=`نسخة بتاريخ ${date(Date.parse(data.at))}. فيها ${number(next.length)} تغيير جديد بالنسبة للجهاز ده. الاستيراد بيضم السجلين ومش بيمسح التعديلات الحالية؛ التعارضات هتظهر للمراجعة.`;
  confirmAction('استرجاع ملف مشفّر',text,'ادمج النسخة',async()=>{await commit(data.items);render();notify('تم استيراد النسخة للمكتبة على الجهاز.');});
 }catch(e){throwToast(e);}
}
function disconnect(reason='المزامنة وقفت على الجهاز ده. مكتبتك المحلية ما اتغيّرتش.'){
 clearTimeout(syncTimer);live?.abort.abort();live=null;stopReason=reason;top();if(route()[0]==='settings')render();
}
const repaintSettings=()=>{top();if(route()[0]==='settings')render();};
async function tryPair(){
 if(settingsBusy||!key)return;if(!bridgeUrl){notify(errors['auth-config'],true);return;}
 settingsBusy=true;const candidate=key;
 try{
  const token=await authorize(bridgeUrl);const abort=new AbortController(), cloud=drive(token,{signal:abort.signal});
  const account=await cloud.account();if(key!==candidate)throw Error('wrong-account');
  const saved=await store.meta('binding');if(saved&&!matching(saved,account,candidate.id))throw Error('wrong-account');
  const recipient=el('bdi',{class:'break',dir:'ltr'},account.email);
  const mode=el('select',{'data-testid':'pairing-mode'},el('option',{value:'join'},'استرجع / اربط جهاز إضافي'),el('option',{value:'first'},'ابدأ النسخ على Drive لأول مرة'));
  dialog('أكّد إن ده حسابك',[el('p',{},'البريد اللي تحقّقنا منه من Google: ',recipient),el('p',{},'المزامنة تستخدم مساحة مكتبتي الخاصة بهذا الحساب فقط. مفيش حساب بديل ولا موافقة ضمنية على أي حساب تاني.'),saved?null:field('نوع الربط',mode,saved?null:'اختار الربط لأول مرة بس لو مفيش مكتبة سابقة بالمفتاح ده على Drive.')],
   saved?'شغّل المزامنة':'أكّد الحساب وابدأ',async()=>{
    const existing=await store.meta('binding');if(key!==candidate||existing&&!matching(existing,account,candidate.id))throw Error('wrong-account');
    if(!saved&&mode.value==='join'){
     let found=false;for await(const f of cloud.list(candidate.id)){const data=await decrypt(await cloud.get(f),candidate,'change',f.object);if(Array.isArray(data)&&data.length){cat.check(data);found=true;break;}}
     if(!found)throw Error('join-empty');
    }
    const next={...account,library:candidate.id};await store.bind(next);
    disconnect('');binding=next;syncError='';lastSync='';cloudBackoff=0;live={token,abort,cloud,key:candidate,binding:next,busy:false};render();queueSync(0);
   });
 }catch(e){throwToast(e);}finally{settingsBusy=false;}
}
function queueSync(ms=1500){if(!live||!navigator.onLine)return;clearTimeout(syncTimer);syncTimer=setTimeout(runSync,Math.max(ms,cloudBackoff-Date.now()));}
async function runSync(){
 const x=live;if(!x||x.busy||!navigator.onLine)return;if(cloudBackoff>Date.now()){queueSync(cloudBackoff-Date.now());return;}x.busy=true;syncError='';repaintSettings();
 try{
  const saved=await store.meta('binding');if(!matching(saved,x.binding,x.key.id))throw Error('wrong-account');
  const result=await syncOnce({store,cloud:x.cloud,session:x.key,binding:x.binding,signal:x.abort.signal});if(x!==live)return;
  lastSync=`آخر مزامنة: ${date(Date.now())} · نزل ${number(result.received)} وطلع ${number(result.sent)} تغيير`;await refreshViews();queueSync(180000);
 }catch(e){if(x!==live)return;if(['auth-expired','wrong-account','unverified-account'].includes(e.message)){disconnect(explain(e));return;}if(e.message==='drive-quota'){cloudBackoff=Date.now()+300000;queueSync(300000);}else if(e.message==='drive-unavailable'||e.name==='TypeError'){cloudBackoff=Date.now()+180000;queueSync(180000);}syncError=explain(e);}
 finally{x.busy=false;repaintSettings();}
}
function showSettings(){
 const pwaMessage=offlineComplete?'ملفات التشغيل الأساسية جاهزة على الجهاز. تقدر تفتح التطبيق من غير إنترنت.':'لسه ما اتأكدناش إن كل ملفات التشغيل جاهزة أوفلاين. افتح الصفحة بالنت قبل التثبيت.';
 const install=section(el('h2',{},'التثبيت والأوفلاين'),notice(pwaMessage,offlineComplete?'':'warning'),updateWaiting?notice('في تحديث جاهز. النسخة الحالية تفضل شغالة لحد ما تقفل كل نوافذ التطبيق.','warning'):null,el('p',{class:'subtle'},'آيفون: من Safari اختار مشاركة ثم إضافة إلى الشاشة الرئيسية. أندرويد: اختار تثبيت التطبيق من قائمة المتصفح، لو الخيار ظهر.'),el('div',{class:'actions'},pendingInstall?button('ثبّت التطبيق',guarded(async()=>{const p=pendingInstall;pendingInstall=null;await p.prompt();render();}),{look:''}):null,button(storagePersistent?'التخزين الدائم مسموح':'اطلب تخزين أكثر ثباتًا',guarded(async()=>{storagePersistent=await navigator.storage?.persist?.()||false;notify(storagePersistent?'المتصفح وافق على حفظ التخزين الدائم.':'المتصفح ما ضمنش التخزين. احتفظ بنسخة خارج الجهاز.');render();}),{look:'secondary',disabled:storagePersistent})));
 const recovery=section(el('h2',{},'نسخة مشفّرة بإيدك'),el('p',{},'نزّل نسخة بتاريخها، وانقلها للجهاز التاني بالطريقة اللي تختارها. لازم نفس مفتاح الاسترجاع عشان تفتحها.'),el('div',{class:'tags'},tag(key?'المفتاح مفتوح في الجلسة':'المفتاح غير مفتوح',key?'':'warn')),el('div',{class:'actions'},button('افتح مفتاح موجود',inputKey,{look:'secondary'}),!key&&!binding?button('اعمل مفتاح جديد',createKey,{look:'secondary'}):null,button('نزّل نسخة مشفّرة',guarded(backupOut),{look:'',disabled:!key}),key?fileControl('استرجع من ملف','backup-file','.raff,application/octet-stream',backupIn):null),sectionText('التطبيق ما يرفعش المفتاح ولا يخزنه بعد قفل الجلسة. نسخ التاريخ تحتوي سجلات وصور قديمة عشان تقدر تسترجعها.'));
 const destination=binding?el('p',{},'الحساب المعتمد: ',el('bdi',{class:'break',dir:'ltr'},binding.email)):el('p',{},'لسه مفيش حساب معتمد. المزامنة اختيارية ومقفولة من البداية.');
 const cloudBox=section(el('h2',{},'مزامنة Google Drive'),destination,!bridgeUrl?notice('الربط مش متفعّل في النسخة دي. لازم تجهيز عناوين النشر واعتماد تطبيق Google قبل تجربة الربط الحقيقي.'):null,stopReason?notice(stopReason):null,syncError?notice(syncError,'error'):null,lastSync?el('p',{class:'subtle'},lastSync):null,el('p',{class:'subtle'},'بعد تأكيد الحساب وفتح المفتاح، التغييرات الجديدة فقط تترفع مشفّرة للمساحة الخاصة بالتطبيق. لو النت قطع، المزامنة تكمل من حالة الجلسة لما يرجع. لو الجلسة أو تصريح Google انتهى، افتح المفتاح وجدّد الحساب.'),el('div',{class:'actions'},live?button(live.busy?'جاري المزامنة…':'زامن الآن',guarded(runSync),{icon:'sync',disabled:live.busy}):button('اختار حساب Google',tryPair,{icon:'sync',disabled:!bridgeUrl||!key||!navigator.onLine}),live?button('أوقف المزامنة',()=>disconnect(),{look:'secondary'}):null));
 const deleted=cat.records('book',{deleted:true}).filter(r=>!r.conflict&&!r.current);
 const risks=section(el('h2',{},'حدود الخصوصية'),el('p',{},'تغييراتك على الجهاز أولًا. مفيش تتبّع أو تحميل بيانات المكتبة في الوضع المحلي. قفل أو حذف بيانات المتصفح ممكن يضيّع النسخة المحلية؛ ماتعتمدش عليها لوحدها.'),el('p',{class:'subtle'},'النسخة المحلية مش صندوق مقفول: أمن الجهاز نفسه مهم. وتشفير النسخ ما يمنعش كود تطبيق متغيّر من رؤية البيانات المفتوحة. راجع مصدر النشر وملفات كل إصدار قبل إدخال مكتبة حقيقية.'));
 return [titled('الخصوصية والنسخ','أنت اللي تختار إمتى بيانات المكتبة تخرج من الجهاز.','إعدادات مكتبتي'),install,recovery,cloudBox,deleted.length?section(el('h2',{},'الكتب المحذوفة'),deleted.slice(0,100).map(r=>record('clock',cat.history('book',r.key).find(h=>h.data)?.data.title||'نسخة محذوفة','موجودة في السجل',`#history/${r.key}`))):null,risks].filter(Boolean);
}
const sectionText=text=>el('p',{class:'subtle'},text);
async function prepareOffline(){
 if(!navigator.serviceWorker)return;
 try{
  const reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
  function status(){offlineComplete=!!navigator.serviceWorker.controller;updateWaiting=!!(reg.waiting&&navigator.serviceWorker.controller);repaintSettings();}
  function watch(w){w?.addEventListener('statechange',status);}reg.addEventListener('updatefound',()=>watch(reg.installing));watch(reg.installing);navigator.serviceWorker.addEventListener('controllerchange',status);status();
 }catch{offlineComplete=false;repaintSettings();}
}
function reachability(){top();repaintSettings();if(navigator.onLine)queueSync(50);else clearTimeout(syncTimer);}
async function init(){
 $('#brand-icon').append(el('img',{src:'./icon-192.png',alt:'',width:43,height:43}));
 try{store=await openStore();cat=await store.catalog();search=await createSearch();binding=await store.meta('binding');storagePersistent=await navigator.storage?.persisted?.()||false;reindex();ready=true;render();prepareOffline();}
 catch(e){view.replaceChildren(titled('المكتبة ما اتفتحتش','ما اتعملش أي مسح للبيانات. افتح النسخة من HTTPS أو localhost، وتأكد إن WebAssembly وIndexedDB متاحين.'),notice(explain(e),'error'));view.removeAttribute('aria-busy');return;}
 store.onChange(()=>{refreshViews().catch(throwToast);});
 addEventListener('hashchange',()=>{if(modal.open)modal.close();render();window.scrollTo(0,0);view.focus({preventScroll:true});});
 addEventListener('online',reachability);addEventListener('offline',reachability);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&live)queueSync(50);});
 addEventListener('beforeinstallprompt',e=>{e.preventDefault();pendingInstall=e;repaintSettings();});
 addEventListener('appinstalled',()=>{pendingInstall=null;repaintSettings();});
}
init();
