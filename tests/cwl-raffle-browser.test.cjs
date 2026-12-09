"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium,webkit}=require("playwright"),engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const root=path.resolve(__dirname,"..");
test("Ticket reveal centers the real winning ticket and fits recording viewports",{timeout:90000},async()=>{
 const b=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await b.newPage({viewport:{width:390,height:844},reducedMotion:"no-preference"}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.hostname!=="raffle.test")return route.abort();
   if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><style>body{margin:12px;background:#151515;font-family:system-ui}main{max-width:1000px;margin:auto}</style><main></main>"});
   if(url.pathname==="/reveal.mjs")return route.fulfill({contentType:"text/javascript",body:fs.readFileSync(path.join(root,"cwl-raffle-reveal.mjs"),"utf8")});
   return route.abort();
  });
  await page.goto("https://raffle.test/");
  await page.evaluate(async()=>{
   const {renderDrawReveal}=await import("/reveal.mjs");
   window.show=(delay=800)=>{window.reveals=0;document.querySelector("main").replaceChildren(renderDrawReveal({winnerName:"Very Long Winner Name 123",winnerTag:"#B",rows:[{tag:"#A",name:"Alpha",tickets:13},{tag:"#B",name:"Very Long Winner Name 123",tickets:19},{tag:"#C",name:"Charlie",tickets:16}],ticket:20,animate:true,weighted:true,test:true,delay,onReveal:()=>window.reveals++}))};
  });
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const [width,height] of [[320,700],[390,844],[430,932],[1366,768],[2560,1440]]){
   await page.setViewportSize({width,height});await page.evaluate(()=>window.show(800));
   const pending=page.locator("[data-raffle-animation]"),winner=page.locator("[data-raffle-winner]");
   assert.equal(await winner.isVisible(),false);
   await page.locator(".draw-stage.settled").waitFor({state:"visible"});
   assert.match(await pending.innerText(),/Das Gewinnlos steht fest!/);
   const geometry=await page.locator(".draw-stage").evaluate(n=>{
    const a=n.getBoundingClientRect(),tile=n.querySelector(".draw-tile:nth-child(37)").getBoundingClientRect();
    return {center:Math.abs((a.left+a.right)/2-(tile.left+tile.right)/2),noOverflow:document.documentElement.scrollWidth<=innerWidth+2};
   });
   assert.ok(geometry.center<2,JSON.stringify(geometry));assert.ok(geometry.noOverflow);
   if(dir)await page.screenshot({path:path.join(dir,"raffle-reel-"+width+".png")});
   await winner.waitFor({state:"visible"});assert.equal(await pending.isVisible(),false);assert.equal(await page.evaluate(()=>window.reveals),1);
   assert.match(await winner.innerText(),/Gewinnlos 21 von 48/);
   if(dir)await page.screenshot({path:path.join(dir,"raffle-winner-"+width+".png")});
  }
  await page.emulateMedia({reducedMotion:"reduce"});await page.evaluate(()=>window.show());
  assert.equal(await page.locator("[data-raffle-winner]").isVisible(),true);assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
