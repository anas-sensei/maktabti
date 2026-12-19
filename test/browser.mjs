import {chromium,devices,webkit} from 'playwright-core';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createPreview} from '../tools/preview.mjs';
const engine=process.env.RAFF_ENGINE==='webkit'?'webkit':'chromium';
const output=process.env.RAFF_SHOTS||'/tmp/raff-screens';await mkdir(output,{recursive:true});
const root=await (async()=>{const s=createPreview().listen(0,'127.0.0.1');await once(s,'listening');return s;})();
const origin=`http://127.0.0.1:${root.address().port}`;
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const photo=fileURLToPath(new URL('./fixtures/synthetic-shelf.jpg',import.meta.url));
const reqs=[],errs=[];
const joined=(context)=>context.newPage().then(page=>{page.on('pageerror',e=>{errs.push(e.message);console.log(e.stack||e.message);});page.on('console',m=>{if(m.type()==='error'&&/content security policy|violat|blocked/i.test(m.text()))errs.push(m.text());console.log('BROWSER SECURITY:',m.text(),m.location());});context.on('request',r=>reqs.push(r.url()));return page;});
const link=(p,name)=>p.getByRole('link',{name,exact:true});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const testId=(p,name)=>p.getByTestId(name);
(async()=>{
 const c=await browser.newContext(engine==='webkit'?{...devices['iPhone 13']}: {...devices['Pixel 7'], viewport:{width:390,height:844},deviceScaleFactor:2});
 const p=await joined(c);p.setDefaultTimeout(4500);await p.goto(origin);await p.getByRole('heading',{name:'مكتبتي',exact:true}).waitFor();
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 if(engine==='chromium'){const cdp=await c.newCDPSession(p);const x=await cdp.send('Page.getInstallabilityErrors');assert.deepEqual(x.installabilityErrors.filter(e=>e.errorId!=='in-incognito'),[]);await cdp.detach();}
 const layout=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await layout(p);await testId(p,'primary-add').click();
 await testId(p,'room').fill('غرفة المكتب');await testId(p,'unit').fill('المكتبة الكبيرة');await testId(p,'shelf-label').fill('الرف التاني');
 await testId(p,'shelf-photo').setInputFiles(photo);await p.locator('figure img').waitFor();await testId(p,'save-shelf').click();
 await link(p,'سجّل كتب الرف').click();
 await testId(p,'title').fill('الأيّام');await testId(p,'author').fill('طه حسين');await testId(p,'position').fill('قدّام، ناحية منتصف الرف');await testId(p,'isbn').fill('978-١٢٣');
 const img=p.locator('figure img');await img.waitFor();await p.waitForFunction(()=>document.querySelector('figure img').naturalWidth>0);
 const box=await img.boundingBox();await img.click({position:{x:box.width*.53,y:box.height*.57}});assert.equal(await p.locator('.pin').isVisible(),true);
 await testId(p,'save-book').click();await p.getByText('النسخة اتحفظت. الرف لسه مختار.').waitFor();const shelf=await testId(p,'book-shelf').inputValue();assert(shelf);
 for(const [title,author,pos] of [['رسالة الغفران','أبو العلاء المعري','يمين الصورة'],['رجال في الشمس','غسان كنفاني','شمال الرف'],['مقدمة ابن خلدون','ابن خلدون','آخر الرف']]){
  await testId(p,'title').fill(title);await testId(p,'author').fill(author);await testId(p,'position').fill(pos);await testId(p,'save-book').click();await p.waitForFunction(()=>document.getElementById('title')?.value==='');assert.equal(await testId(p,'book-shelf').inputValue(),shelf);
 }
 assert(reqs.every(url=>url.startsWith(origin+'/')));
 // Force browser offline and navigate/reload; no server network allowed for the cached shell.
 await c.setOffline(true);await link(p,'المكتبة').click();await p.reload();await p.getByRole('heading',{name:'مكتبتي',exact:true}).waitFor();
 await p.getByText('بدون إنترنت',{exact:true}).waitFor();await layout(p);
 if(engine==='chromium')await p.screenshot({path:`${output}/01-catalog-offline-${engine}.png`,fullPage:true});
 await testId(p,'search').fill('الايام');await p.getByText('١ نتيجة',{exact:false}).waitFor();
 await p.getByText('الأيّام',{exact:true}).click();await p.getByRole('heading',{name:'الأيّام',exact:true}).waitFor();await p.locator('.pin:visible').waitFor();
 const position=await p.locator('.pin').evaluate(x=>[parseFloat(x.style.left),parseFloat(x.style.top)]);assert(Math.abs(position[0]-53)<2);assert(Math.abs(position[1]-57)<2);
 if(engine==='chromium')await p.screenshot({path:`${output}/02-exact-location-${engine}.png`,fullPage:true});
 // Add another copy while offline. Same title, distinct record.
 await p.goto(`${origin}/#new/${shelf}`);await testId(p,'title').fill('الأيّام');await testId(p,'author').fill('طه حسين');await testId(p,'position').fill('نسخة تانية في اليمين');await testId(p,'repeat').uncheck();await testId(p,'save-book').click();
 await p.getByText('نسخة تانية في اليمين',{exact:true}).waitFor();await p.reload();await p.getByText('نسخة تانية في اليمين',{exact:true}).waitFor();
 // Replace the actual shelf image: old pin must never be applied to the new image, even if pixels happen to match.
 await p.goto(`${origin}/#shelf-edit/${shelf}`);await testId(p,'shelf-photo').setInputFiles(photo);await p.getByText('الصورة الجديدة هتتحفظ مع الرف.',{exact:false}).waitFor();await testId(p,'save-shelf').click();
 await link(p,'المكتبة').click();await testId(p,'search').fill('الايام');await p.getByText('الأيّام',{exact:true}).filter({visible:true}).first().click();
 // Choose the originally marked copy by its exact position if UUID order put the other copy first.
 if(!await p.getByText('قدّام، ناحية منتصف الرف',{exact:true}).count()){
  await link(p,'رجوع للمكتبة').click();await p.locator('.record a').filter({hasText:'قدّام، ناحية منتصف الرف'}).click();
 }
 await p.getByText('المكان يحتاج مراجعة',{exact:true}).waitFor();assert.equal(await p.locator('.pin:visible').count(),0);
 await p.locator('#toast').waitFor({state:'hidden',timeout:6000});if(engine==='chromium')await p.screenshot({path:`${output}/03-stale-marker-${engine}.png`,fullPage:true});
 // Rename + update propagates via local database with no network.
 await link(p,'تعديل النسخة').click();await testId(p,'title').fill('الأيّام، النسخة الأولى');await testId(p,'save-book').click();await p.getByRole('heading',{name:'الأيّام، النسخة الأولى'}).waitFor();
 // Backup offline, with fresh generated code and actual file downloaded from the UI.
 await link(p,'الخصوصية والنسخ').click();await p.getByText('ملفات التشغيل الأساسية جاهزة على الجهاز.',{exact:false}).waitFor();
 assert.equal(await btn(p,'اختار حساب Google').isDisabled(),true);
 await btn(p,'اعمل مفتاح جديد').click();const code=await testId(p,'generated-key').textContent();await testId(p,'key-saved').check();await btn(p,'استخدم المفتاح').click();
 const saved=p.waitForEvent('download');await btn(p,'نزّل نسخة مشفّرة').click();const download=await saved;const downloaded=await download.path();assert(download.suggestedFilename().endsWith('.raff'));assert(downloaded);
 // Independent browser profile: same origin but a fresh device database.
 const other=await browser.newContext({viewport:{width:320,height:770},acceptDownloads:true});const q=await joined(other);q.setDefaultTimeout(4500);await q.goto(origin);await q.getByText('مكتبتك لسه فاضية').waitFor();
 await q.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await other.setOffline(true);await link(q,'الخصوصية والنسخ').click();await btn(q,'افتح مفتاح موجود').click();await testId(q,'recovery-key').fill(code);await btn(q,'افتح المفتاح').click();await testId(q,'backup-file').setInputFiles(downloaded);
 await q.getByRole('heading',{name:'استرجاع ملف مشفّر'}).waitFor();await btn(q,'ادمج النسخة').click();await q.getByText('تم استيراد النسخة للمكتبة على الجهاز.').waitFor();await link(q,'المكتبة').click();
 await q.getByText('الأيّام، النسخة الأولى',{exact:true}).waitFor();assert.equal(await q.locator('.record').count(),5);await layout(q);
 assert(reqs.every(url=>url.startsWith(origin+'/')));assert.deepEqual(errs,[]);assert.equal(await q.locator('.stats').textContent().then(v=>v.includes('null')),false);
 console.log(`PASS ${engine}: 390px/320px RTL screens; shelf photo, repeat entry, offline reload/add/update, Arabic WASM search, exact marker, stale-photo safety, protected settings, encrypted backup/independent-device restore. Requests only to loopback preview (${reqs.length}).`);
 await other.close();await c.close();
})().finally(async()=>{await browser.close();await new Promise(r=>root.close(r));});
