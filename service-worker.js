const CACHE="cwl-planer-v1-1-0";
const ASSETS=["./","./index.html","./manifest.webmanifest","./brand-icon-192.png","./brand-icon-512.png","./CWL_Mitgliederliste_Vorlage.csv"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));self.skipWaiting()});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  const url=new URL(e.request.url);
  // The Cloud app is online-only. Never serve stale JavaScript modules from
  // the offline planner's cache: old code broke Safari member synchronization.
  const cloudModule=/\/(?:cloud-app\.html|cloud-sync\.mjs|cloud-member-rule-[a-z-]+\.mjs|cwl-notification-[a-z-]+\.mjs|cloud-backups\.mjs|cloud-portable-backup-(?:core|ui|release-gate)\.mjs|cloud-version\.json|cloud-release-history\.mjs|cloud-help(?:-content|-view)?\.(?:mjs|css)|clan-management-missed-core\.js|clan-management-cw-core\.js|clan-management-cw-view\.js|cwl-live(?:-core)?\.mjs|cwl-current-war\.mjs|cwl-(?:archive-recap|comparable-form|group-archive|season-lifecycle|season-view|unified-archive-core)\.mjs|cwl-goldpass-(?:core|view|confirms)\.mjs|cwl-raffle-reveal\.mjs|cwl-activity-(?:raffle-core|campaign|campaign-view|member-view)\.mjs|cwl-grind-qualification\.mjs|cwl-stats-workspace\.(?:mjs|css)|cwl-stats(?:-core|-archive|-analysis|-source-reconciliation)?\.mjs|cwl-clashperk-(?:xlsx|import-db|evidence)\.mjs|cwl-ranked(?:-view\.mjs|\.css)|cwl-member-form-history\.mjs|cwl-planning-core\.js|cwl-plan-rules\.js|cwl-strategic-[a-z-]+\.mjs|shell-[a-z0-9-]+\.(?:mjs|css))$/.test(url.pathname);
  const grindPublic=/\/(?:grind\.html|grind-public\.css|grind-public-(?:app|view)\.mjs|grind-obsidian(?:-[a-z-]+)?\.(?:mjs|css))$/.test(url.pathname);
  if(url.origin===self.location.origin && (grindPublic||(/\/cwl-raffle-reveal\.mjs$/.test(url.pathname)&&url.searchParams.get('grind-public')==='1'))){
    e.respondWith(fetch(e.request,{cache:"no-store"}));return;
  }
  if(url.origin===self.location.origin && cloudModule){
    e.respondWith(fetch(e.request,{cache:"no-store"}));return;
  }
  const isNavigation=e.request.mode==="navigate"||url.pathname.endsWith("/index.html")||url.pathname.endsWith("/cwl_planer/");
  if(isNavigation){
    // Only the main planner may update the offline index.html fallback.
    // Alpha/extra HTML pages must never replace the offline main application.
    const isMain=url.pathname.endsWith("/index.html")||url.pathname.endsWith("/cwl_planer/");
    if(!isMain){e.respondWith(fetch(e.request,{cache:"no-store"}).catch(()=>caches.match(e.request).then(r=>r||Response.error())));return}
    e.respondWith(fetch(e.request,{cache:"no-store"}).then(r=>{if(r&&r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put("./index.html",copy))}return r}).catch(()=>caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(e.request).then(cached=>cached||fetch(e.request).then(r=>{if(r&&r.ok&&url.origin===self.location.origin){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return r})));
});
