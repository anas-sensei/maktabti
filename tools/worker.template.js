const scope=new URL(self.registration.scope);
const base=`raff-shell-${scope.pathname}-`;
const name=base+RELEASE;
const manifest=new Map(ASSETS.map(([url,integrity])=>[new URL(url,scope).href,integrity]));
self.addEventListener('install',ev=>ev.waitUntil((async()=>{
 try{const cache=await caches.open(name);await cache.addAll([...manifest].map(([url,integrity])=>new Request(url,{integrity,cache:'reload',credentials:'same-origin'})));}
 catch(e){await caches.delete(name);throw e;}
 // No automatic skipWaiting. Keep opened tabs on their current version until closed.
})()));
self.addEventListener('activate',ev=>ev.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(base)&&key!==name)await caches.delete(key);await self.clients.claim();
})()));
self.addEventListener('fetch',ev=>{
 const req=ev.request, url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==scope.origin)return;
 const target=req.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL('index.html',scope).pathname)?new URL('index.html',scope).href:manifest.has(url.href)?url.href:null;
 if(!target)return;
 ev.respondWith((async()=>{const c=await caches.open(name),r=await c.match(target);return r||new Response('Offline app files are incomplete. Reopen online to prepare.',{status:503});})());
});
