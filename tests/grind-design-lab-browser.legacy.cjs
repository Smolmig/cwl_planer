"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium,webkit}=require("playwright"),engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const root=path.resolve(__dirname,"..");
test("Design Lab v2 keeps complete category cards and one adaptive shell across routes",{timeout:90000},async()=>{
 const b=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await b.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const assets={"grind-design-lab.html":"text/html","grind-design-system.css":"text/css","grind-design-lab.mjs":"text/javascript","grind-ui-components.mjs":"text/javascript"};
  await page.route("**/*",route=>{const u=new URL(route.request().url()),file=u.pathname.slice(1);return u.hostname==="design.test"&&assets[file]?route.fulfill({contentType:assets[file],body:fs.readFileSync(path.join(root,file),"utf8")}):route.abort()});
  await page.goto("https://design.test/grind-design-lab.html");await page.locator(".personal").waitFor();
  assert.equal(await page.locator(".personal .goal").count(),6);
  assert.equal(await page.locator(".player-grid .panel").count(),12);
  for(const [width,height] of [[320,700],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080],[2560,1440],[3440,1440]]){
   await page.setViewportSize({width,height});
   await page.waitForFunction(w=>innerWidth===w&&matchMedia("(min-width:1000px)").matches===(w>=1000),width);
   const geo=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+2,nav:getComputedStyle(document.querySelector(".nav")).flexDirection,columns:getComputedStyle(document.querySelector(".player-grid")).gridTemplateColumns.split(" ").length,goals:[...document.querySelectorAll(".player-grid .panel")].every(p=>p.querySelectorAll(".goal").length===6)}));
   assert.equal(geo.overflow,false,JSON.stringify({width,geo}));assert.equal(geo.nav,width>=1000?"column":"row");assert.ok(geo.goals);
   if(width>=1366)assert.ok(geo.columns>=2,JSON.stringify({width,geo}));
  }
  await page.getByRole("navigation").getByRole("button",{name:"Spieler",exact:false}).click();await page.getByRole("searchbox").fill("bravo");
  assert.equal(await page.locator(".player-grid .panel").count(),1);
  await page.getByRole("button",{name:"Als meinen Spieler wählen"}).click();assert.match(await page.locator(".personal").innerText(),/Bravo/);
  await page.getByRole("navigation").getByRole("button",{name:"Event",exact:false}).click();assert.match(await page.locator(".page").innerText(),/1 Goldpass/);
  await page.getByRole("navigation").getByRole("button",{name:"Übersicht",exact:false}).click();assert.match(await page.locator(".personal").innerText(),/Bravo/);
  await page.reload();await page.locator(".personal").waitFor();assert.match(await page.locator(".personal").innerText(),/Bravo/);
  assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
