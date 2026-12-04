"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium,webkit}=require("playwright"),engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium,root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
test("notification bell and native dialog fit mobile and desktop, scope reset closes and clears",{timeout:90000},async()=>{
 const browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
   const url=new URL(route.request().url()),name=url.pathname.slice(1);
   if(url.hostname!=="notification.test")return route.abort();
   if(name==="app")return route.fulfill({contentType:"text/html",body:html});
   if(["cwl-notification-view.mjs","cwl-notification-core.mjs"].includes(name))return route.fulfill({contentType:"text/javascript",body:fs.readFileSync(path.join(root,name),"utf8")});
   return route.abort();
  });
  await page.goto("https://notification.test/app");
  await page.evaluate(async()=>{
   document.body.classList.add("cloud-mode");
   const clan=document.getElementById("headerClanName");clan.hidden=false;clan.textContent="Langer Clanname United Test";
   const {createCwlNotificationView}=await import("/cwl-notification-view.mjs");
   window.__scope={account:"a",clan:"c",role:"owner",epoch:1};
   window.__view=createCwlNotificationView({context:()=>window.__scope,storage:localStorage});
   window.__feed=(id)=>window.__view.accept({scope:window.__scope,epoch:window.__scope.epoch,complete:true,people:[{user_id:"b",display_name:"Vize"}],events:[1,id].filter((x,i,a)=>a.indexOf(x)===i).map(id=>({id,actor_id:"b",event_type:"profile_updated",created_at:"2026-12-03T19:00:00Z",details:{spieleraenderungen:[{name:"Sehr langer Testspieler "+("X".repeat(45)),felder:{fixed:[false,true]}}]}}))});
   window.__feed(1);window.__feed(2);
  });
  const bell=page.locator("#cwlNotificationButton"),dialog=page.locator("#cwlNotificationDialog"),dir=process.env.CWL_UX_SCREENSHOTS;
  if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const [width,height] of [[320,700],[390,844],[1366,768],[3440,1440]]){
   await page.setViewportSize({width,height});
   for(const theme of ["arena","dark","light","cyber","cyberlight"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    await bell.click();assert.equal(await dialog.isVisible(),true);
    const geometry=await dialog.evaluate(n=>{
     const r=n.getBoundingClientRect(),b=document.getElementById("cwlNotificationButton").getBoundingClientRect(),top=document.querySelector(".topbar").getBoundingClientRect();
     return {inside:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1,scroll:n.scrollWidth<=n.clientWidth+2,bell:b.left>=top.left&&b.right<=top.right+1&&b.width>=31,controls:[...n.querySelectorAll("button")].filter(x=>x.getClientRects().length).every(x=>x.getBoundingClientRect().height>=43),page:document.documentElement.scrollWidth<=innerWidth+3};
    });
    assert.ok(Object.values(geometry).every(Boolean),JSON.stringify({width,height,theme,geometry}));
    if(dir&&theme==="arena")await page.screenshot({path:path.join(dir,"notifications-"+width+".png")});
    // Native Escape cancellation and focus restoration are processed by
    // the browser event loop; do not sample visibility in the same tick.
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden",timeout:5000});
    await page.waitForFunction(()=>document.activeElement===document.getElementById("cwlNotificationButton"),null,{timeout:5000});
    assert.equal(await bell.evaluate(n=>document.activeElement===n),true,"native dialog restores focus");
   }
  }
  await bell.click();await page.locator("#cwlNotificationMarkAll").click();assert.equal(await page.locator("#cwlNotificationCount").isVisible(),false);
  await page.evaluate(()=>{window.__scope={account:"other",clan:"d",role:"viewer",epoch:2};window.__view.reset()});
  assert.equal(await dialog.isVisible(),false);assert.equal(await bell.isVisible(),false);assert.equal(await page.locator("#cwlNotificationList").textContent(),"");assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
