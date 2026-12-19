const CACHE='anywhere-workout-v2.2';
const BASE=new URL('./',self.registration.scope);
const FILES=['./','./index.html','./styles.css','./app.js','./manifest.webmanifest','./icon.svg','./ding.wav']
  .map(path=>new URL(path,BASE).href);

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(FILES.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('anywhere-workout-v')&&key!==CACHE)
    .map(key=>caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==BASE.origin||!url.pathname.startsWith(BASE.pathname))return;
  url.search='';
  if(!FILES.includes(url.href))return;
  event.respondWith(caches.open(CACHE).then(async cache=>
    (await cache.match(url.href))||fetch(request)));
});
