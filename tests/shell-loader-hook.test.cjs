"use strict";
// Loader hook in cloud-app.html: shell only on explicit switch, existing UI is the default and the fallback.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
test("Hook ist einmal vorhanden, Standard aus, nutzt die Schalter-Namen und beruehrt die Staging-Anker nicht",()=>{
 assert.equal(html.split("</body>").length,2,"genau ein Body-Ende (Staging-Anker)");
 assert.equal(html.split("<head>").length,2,"genau ein Head-Anfang (Staging-Anker)");
 assert.ok(!html.includes('<div id="app-shell-root"'),"Wurzel wird erst zur Laufzeit angelegt");
 const i=html.indexOf('const KEY="cwl_shell_ui_v1"');assert.ok(i>0);
 assert.match(html.slice(i,i+1100),/if\(!on\)return;/,"ohne Schalter passiert nichts");
 assert.match(html,/import\("\.\/shell-app\.mjs\?v=1\.74\.0"\)/);
});
function serve({broken=false}={}){
 return http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://x").pathname.slice(1)||"cloud-app.html";
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(broken&&name==="shell-app.mjs"){res.writeHead(500);res.end("boom");return}
  if(/^[a-zA-Z0-9_-]+\.(html|js|mjs|css)$/.test(name)&&fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":"text/javascript"});res.end(fs.readFileSync(path.join(root,name)));return}
  res.writeHead(404);res.end("");
 });
}
async function withPage(opts,fn){
 const s=serve(opts);await new Promise(r=>s.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await fn(page,"http://127.0.0.1:"+s.address().port+"/cloud-app.html",errors);
 }finally{await browser.close();s.close()}
}
test("Standard: bestehende Oberflaeche, keine Shell geladen",{timeout:90000},async()=>{
 await withPage({},async(page,url)=>{
  const loaded=[];page.on("request",r=>loaded.push(r.url()));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForTimeout(600);
  assert.equal(await page.locator("#app-shell-root").count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.shell||null),null);
  assert.ok(!loaded.some(u=>/shell-/.test(u)),"keine Shell-Datei angefragt");
  assert.ok(await page.locator("#view-plan").count()>0);
 });
});
test("?shell=1 mountet die Shell, blendet die bestehende Oberflaeche aus und die Bruecke schaltet zurueck",{timeout:90000},async()=>{
 await withPage({},async(page,url,errors)=>{
  await page.goto(url+"?shell=1",{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:20000});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.shell),"on");
  assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_shell_ui_v1")),"1","Schalter bleibt in diesem Browser");
  assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById("view-plan")).display==="none"||!document.getElementById("view-plan").offsetParent),true,"alte Ansicht ist nicht sichtbar");
  const bridge=await page.evaluate(()=>[...document.querySelectorAll("a[href*='cloud-app.html']")].map(a=>a.href));
  assert.ok(bridge.every(h=>/\?shell=0$/.test(h)),"alle Bruecken oeffnen die bestehende Oberflaeche: "+bridge.join(","));
  await page.goto(url+"?shell=0",{waitUntil:"domcontentloaded"});await page.waitForTimeout(500);
  assert.equal(await page.locator("#app-shell-root").count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_shell_ui_v1")),null);
  assert.deepEqual(errors.filter(e=>!/esm\.sh|Failed to fetch|NetworkError|dynamically imported/i.test(e)),[]);
 });
});
test("Rueckfall: scheitert das Laden der Shell, bleibt die bestehende Oberflaeche sichtbar",{timeout:90000},async()=>{
 await withPage({broken:true},async(page,url)=>{
  await page.goto(url+"?shell=1",{waitUntil:"domcontentloaded"});await page.waitForTimeout(1500);
  assert.equal(await page.locator("#app-shell-root").count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.shell||null),null);
  assert.ok(await page.locator("#view-plan").evaluate(e=>e.isConnected));
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).display),"none");
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains("shell-boot")),false,"der Ladeschirm ist weg");
  assert.equal(await page.locator("#shellBoot").isVisible(),false);
  assert.equal(await page.locator("body > .app").evaluate(e=>getComputedStyle(e).visibility),"visible");
  assert.equal(await page.evaluate(()=>[...document.body.children].filter(e=>e.style.display==="none").length),0,"nichts wurde ausgeblendet");
 });
});

test("TEST-Seite: Shell ist Standard, ?shell=0 gilt nur fuer den Aufruf, der Rueckfall bleibt; LIVE-Host und fremde Hosts laden nie",{timeout:120000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const mk=async host=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844}});
   await ctx.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.hostname!==host){route.abort();return}
    const name=u.pathname.slice(1)||"cloud-app.html";
    if(name==="cloud-sync.mjs"){route.fulfill({status:200,contentType:"text/javascript",body:"export {};"});return}
    if(/^[a-zA-Z0-9_-]+\.(html|js|mjs|css)$/.test(name)&&fs.existsSync(path.join(root,name))){
     route.fulfill({status:200,contentType:name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":"text/javascript",body:fs.readFileSync(path.join(root,name))});return}
    route.fulfill({status:404,body:""});
   });
   return {ctx,page:await ctx.newPage()};
  };
  // TEST site: on by default
  let {ctx,page}=await mk("cwl-planer-test.github.io");
  await page.goto("http://cwl-planer-test.github.io/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:20000});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.shell),"on","Standard auf der TEST-Seite");
  // the previous interface is a one-off view; the next start is the new one again
  await page.goto("http://cwl-planer-test.github.io/cloud-app.html?shell=0",{waitUntil:"domcontentloaded"});await page.waitForTimeout(500);
  assert.equal(await page.locator("#app-shell-root").count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_shell_ui_v1")),null,"nichts wird gemerkt");
  await page.goto("http://cwl-planer-test.github.io/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:20000});
  // a device that the old sign-in link had switched off comes back on its own
  await page.evaluate(()=>localStorage.setItem("cwl_shell_ui_v1","0"));
  await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:20000});
  assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_shell_ui_v1")),null);
  await ctx.close();
  // auth links never mount the shell, even on the TEST site
  ({ctx,page}=await mk("cwl-planer-test.github.io"));
  await page.goto("http://cwl-planer-test.github.io/cloud-app.html?type=recovery",{waitUntil:"domcontentloaded"});await page.waitForTimeout(800);
  assert.equal(await page.locator("#app-shell-root").count(),0);
  // an invitation link stays in the new interface (it has its own invitation dialog)
  await page.goto("http://cwl-planer-test.github.io/cloud-app.html?invite="+"A".repeat(24),{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:20000});
  await ctx.close();
  // LIVE host and unknown hosts: never, not even with the switch
  for(const host of ["smolmig.github.io","example.com"]){
   ({ctx,page}=await mk(host));
   const loaded=[];page.on("request",r=>loaded.push(r.url()));
   await page.goto("http://"+host+"/cloud-app.html?shell=1",{waitUntil:"domcontentloaded"});await page.waitForTimeout(800);
   assert.equal(await page.locator("#app-shell-root").count(),0,host);
   assert.ok(!loaded.some(u=>/shell-/.test(u)),host+": keine Shell-Datei angefragt");
   await ctx.close();
  }
 }finally{await browser.close()}
});

test("Start: bis die neue Oberflaeche steht, ist die bisherige weder sichtbar noch bedienbar; ein Haenger bietet Wege an statt selbst umzuschalten",{timeout:120000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const mime={html:"text/html",js:"text/javascript",mjs:"text/javascript",css:"text/css"};
  const open=async(host,gate)=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844}});
   await ctx.route("**/*",async route=>{
    const u=new URL(route.request().url()),name=u.pathname.slice(1)||"cloud-app.html";
    if(u.hostname!==host)return route.abort();
    if(name==="cloud-sync.mjs")return route.fulfill({status:200,contentType:"text/javascript",body:"export {};"});
    if(!/^[a-zA-Z0-9_-]+\.(html|js|mjs|css)$/.test(name)||!fs.existsSync(path.join(root,name)))return route.fulfill({status:404,body:""});
    if(name==="shell-app.mjs")await gate;
    route.fulfill({status:200,contentType:mime[name.split(".").pop()],body:fs.readFileSync(path.join(root,name))});
   });
   const page=await ctx.newPage();await page.goto("http://"+host+"/cloud-app.html",{waitUntil:"domcontentloaded"});return{ctx,page};
  };
  const state=page=>page.evaluate(()=>({boot:document.documentElement.classList.contains("shell-boot"),app:getComputedStyle(document.querySelector("body > .app")).visibility,nav:getComputedStyle(document.querySelector("body > nav.bottomnav")).visibility,screen:getComputedStyle(document.getElementById("shellBoot")).display,choices:getComputedStyle(document.querySelector("#shellBoot > div")).display}));
  let release;const slowLoad=new Promise(r=>release=r);
  let {ctx,page}=await open("cwl-planer-test.github.io",slowLoad);
  assert.deepEqual(await state(page),{boot:true,app:"hidden",nav:"hidden",screen:"flex",choices:"none"});
  release();
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:20000});
  await page.waitForFunction(()=>!document.documentElement.classList.contains("shell-boot"));
  assert.equal(await page.locator("#shellBoot").isVisible(),false);
  await ctx.close();
  // hanging load: after the grace period the person chooses
  ({ctx,page}=await open("cwl-planer-test.github.io",new Promise(()=>{})));
  await page.waitForSelector("#shellBootLegacy",{state:"visible",timeout:20000});
  await page.click("#shellBootLegacy");
  await page.waitForURL(/shell=0/);await page.waitForLoadState("domcontentloaded");
  assert.equal(await page.locator("#app-shell-root").count(),0);
  assert.equal(await page.locator("body > .app").evaluate(e=>getComputedStyle(e).visibility),"visible");
  await ctx.close();
  // LIVE host: no boot screen at all
  ({ctx,page}=await open("smolmig.github.io",Promise.resolve()));
  await page.waitForTimeout(400);
  const live=await state(page);assert.equal(live.boot,false);assert.equal(live.screen,"none");assert.equal(live.app,"visible");
  await ctx.close();
 }finally{await browser.close()}
});
