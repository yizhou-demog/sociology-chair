// Only handle this game's public files. Saves live in the player's browser.
'use strict';
const root = new URL(self.registration.scope);
const prefix = 'sociology-chair:' + root.pathname + ':';
const version = prefix + 'bed2ab938374fd';
const urls = ['','manifest.webmanifest','icon-192.png','icon-512.png'].map(path=>new URL(path,root).href);
const main = urls[0];

function asset(url){
  if (url.origin !== root.origin) return null;
  if (url.pathname === root.pathname + 'index.html') return main;
  const key = url.origin + url.pathname;
  return urls.includes(key) ? key : null;
}
async function saveShell(){
  const cache = await caches.open(version);
  await cache.addAll(urls.map(u=>new Request(u,{cache:'no-cache',credentials:'omit'})));
}
async function complete(){
  const cache=await caches.open(version);
  const files=await Promise.all(urls.map(u=>cache.match(u)));
  return files.every(r=>r && r.ok);
}
self.addEventListener('install',event=>{
  event.waitUntil(saveShell().then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{
  const type=event.data?.type;
  if(!['ECON_CHAIR_OFFLINE_STATUS','ECON_CHAIR_PREPARE_OFFLINE'].includes(type))return;
  event.waitUntil((async()=>{
    let ready=false;
    try{
      if(type==='ECON_CHAIR_PREPARE_OFFLINE')await saveShell();
      ready=await complete();
    }catch{}
    event.ports[0]?.postMessage({type:'ECON_CHAIR_OFFLINE_STATUS',ready});
  })());
});
// Prefer a fresh document on visits. A failed or slow connection falls back to the
// last successful game, including visits via index.html and shared query strings.
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const key=asset(new URL(req.url));
  if(!key)return;
  const cache=caches.open(version);
  const local=cache.then(c=>c.match(key)).catch(()=>null);
  const fresh=(async()=>{
    const response=await fetch(key,{cache:'no-cache',credentials:'omit'});
    if(!response.ok || response.redirected)throw Error('unavailable');
    const copy=response.clone();
    try{await (await cache).put(key,copy)}catch{}
    return response;
  })();
  event.waitUntil(fresh.then(()=>{},()=>{}));
  event.respondWith((async()=>{
    const prior=await local;
    if(!prior)return fresh.catch(()=>fetch(req));
    if(key!==main)return prior;
    return Promise.race([fresh.catch(()=>prior),new Promise(resolve=>setTimeout(()=>resolve(prior),3000))]);
  })());
});
