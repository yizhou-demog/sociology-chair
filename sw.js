// Caches contain only public resources. Local careers and other sites are outside the cache scope.
'use strict';
const root=new URL(self.registration.scope),prefix='sociology-chair:'+root.pathname+':';
const build="0a6ff32605efa6a7",version=prefix+build, main=root.href;
const urls=["","manifest.webmanifest","icon-192.png","icon-512.png","campus-16446872692e.css","faculty-4e895a96526f.js","office-ef240c403200.js","portraits-505d34256180.webp"].map(name=>new URL(name,main).href);
function asset(u){
 if(u.origin!==root.origin)return null;
 if(u.pathname===root.pathname+'index.html')return main;
 const key=u.origin+u.pathname;return urls.includes(key)?key:null;
}
async function saveShell(){
 const cache=await caches.open(version);
 const cached=await Promise.all(urls.map(url=>cache.match(url)));
 const todo=urls.filter((url,i)=>!cached[i]);
 if(!todo.length)return;
 await cache.addAll(todo.map(url=>new Request(url,{cache:url===main?'no-cache':'force-cache',credentials:'same-origin'})));
 const html=await (await cache.match(main)).text();
 if(!html.includes('name="chair-build" content="'+build+'"')){
   await cache.delete(main);throw Error('Pages deployment is still updating');
 }
}
async function complete(){
 const cache=await caches.open(version);
 return (await Promise.all(urls.map(u=>cache.match(u)))).every(r=>r&&r.ok);
}
self.addEventListener('install',e=>e.waitUntil(saveShell().then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 await self.clients.claim();
 await Promise.all((await caches.keys()).filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)));
})()));
self.addEventListener('message',event=>{
 const type=event.data?.type;
 if(!['ECON_CHAIR_OFFLINE_STATUS','ECON_CHAIR_PREPARE_OFFLINE'].includes(type))return;
 event.waitUntil((async()=>{
   let ready=false;
   try{if(type==='ECON_CHAIR_PREPARE_OFFLINE')await saveShell();ready=await complete()}catch{}
   event.ports[0]?.postMessage({type:'ECON_CHAIR_OFFLINE_STATUS',build,ready});
 })());
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const key=asset(new URL(event.request.url));if(!key)return;
 const local=caches.open(version).then(c=>c.match(key)).catch(()=>null);
 if(key!==main){
   if(event.request.cache==='reload')return; // Integrity recovery must bypass the failed offline entry.
   event.respondWith(local.then(r=>r||fetch(event.request)));return;
 }
 // Each build keeps a coherent offline entry. Revalidate the small shell during online navigation.
 const fresh=fetch(main,{cache:'no-cache',credentials:'same-origin'}).then(r=>{
   if(!r.ok||r.redirected)throw Error('Unavailable');return r;
 });
 event.waitUntil(fresh.then(()=>{},()=>{}));
 event.respondWith((async()=>{
   const prior=await local;
   if(!prior)return fresh.catch(()=>fetch(event.request));
   return Promise.race([fresh.catch(()=>prior),new Promise(r=>setTimeout(()=>r(prior),1400))]);
 })());
});
