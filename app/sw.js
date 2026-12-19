const RELEASE="40bc6f8663dd7e7327e2";
const ASSETS=[
  [
    "auth.mjs",
    "sha256-HlWebAY4jHxyJBM6rJDjX/wufT6B+Un1Fev+ge/nbOI="
  ],
  [
    "backup.mjs",
    "sha256-mv0pcNpN53qihjM2LJSSe7wTef/FPaDz/G/aSMCbOJo="
  ],
  [
    "cloud.mjs",
    "sha256-6b23Go3SPRjknfnLJvmgZSDK3JrJHsacQOGcn//X1rk="
  ],
  [
    "config.mjs",
    "sha256-TCcZu9PpNmAczy24vvrxY+F1Q4adX4QPJR5/VOWRJUI="
  ],
  [
    "db.mjs",
    "sha256-+5iQJ3tPUjOKP8jNnS/VIAB/8n1jUNWIJS433BnZp6I="
  ],
  [
    "icon-192.png",
    "sha256-cpZV9kIMYzGCD2Tn8sfs+8J75MRPke2t8lemT+VKTzY="
  ],
  [
    "icon-512.png",
    "sha256-o8BEMEuYgseQp3oQEn96JBxg6rYF91B9Xld/zOvJzeI="
  ],
  [
    "index.html",
    "sha256-vbCu++zAk20Cke997cxBpaQd1ZMOv5oVbzoH/5NPG4g="
  ],
  [
    "main.mjs",
    "sha256-1gusmsrMwZiM9zzkSFm5vxc+2jz0+O9V6uTS8OrZUlQ="
  ],
  [
    "manifest.webmanifest",
    "sha256-jLKFGmwP0l50bwvK1N714cGiNileeNiBw8DRGrk44hY="
  ],
  [
    "model.mjs",
    "sha256-1wNaJRKC5o0qD1FdMOhCykFkjDIKzzW5z+8YnzQwbjg="
  ],
  [
    "photo.mjs",
    "sha256-302kb4WFrkmSQ4saj6He9iyIZNiwMqbl6AygP+M+AN8="
  ],
  [
    "search.mjs",
    "sha256-6efBkOvGWaBck6M7HB4xUG02H0Wy2Hv5VldiiZ885kA="
  ],
  [
    "search.wasm",
    "sha256-fvdHfLx+dNy1HFZC1wPmOok8f5X49WEsqYPANVk1FK0="
  ],
  [
    "secure.mjs",
    "sha256-7A/Liba3yWmzImNClRNHst8jwyfhBa5KHjLPvmRdgRw="
  ],
  [
    "styles.css",
    "sha256-N9SRmhbfVd+oL9q03e+um2oJsrt+aWoxsnkdlla6V9I="
  ],
  [
    "ui.mjs",
    "sha256-tdg5eolhMAP5VyKX9pKldXrlEGVBizpKQLUmUcpHN04="
  ]
];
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
