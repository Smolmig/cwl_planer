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

test("CWL Goldpass participant grid fits mobile and wide viewports without filtering the draw pool",{timeout:90000},async()=>{
 const b=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await b.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8"),styles=[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join("\n");
  await page.route("**/*",route=>{
   const url=new URL(route.request().url());if(url.hostname!=="raffle.test")return route.abort();
   if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><style>"+styles+"</style><section id='view-goldpass' class='view active'><main id='goldpassContent' class='card'></main></section>"});
   const file=url.pathname.slice(1);return ["cwl-goldpass-view.mjs","cwl-goldpass-core.mjs","cwl-raffle-reveal.mjs","cwl-live-core.mjs"].includes(file)?route.fulfill({contentType:"text/javascript",body:fs.readFileSync(path.join(root,file),"utf8")}):route.abort();
  });
  await page.goto("https://raffle.test/");
  await page.evaluate(async()=>{
   const {createGoldpassPreview}=await import("/cwl-goldpass-view.mjs");
   const {RAFFLE_PRESETS,rafflePreview}=await import("/cwl-goldpass-core.mjs");
   const own="#2PYL",tags="0289PYLQGRJCUV",e={season:"2026-11",complete:true,ended:5,warCount:5,players:Array.from({length:21},(_,i)=>({tag:"#2P"+tags[i%tags.length]+tags[Math.floor(i/tags.length)],name:"Spieler "+String(i).padStart(2,"0")+(i===0?" mit einem langen Namen":""),appearances:5,attacks:5,stars:15,one:0,two:0,three:5,missed:0}))};
   const rules={...RAFFLE_PRESETS.fair};window.calls=[];
   const v=createGoldpassPreview({root:document.querySelector("main"),getProfile:()=>({archives:[]}),getContext:()=>({owner:true,clanId:"A",clanTag:own}),listSeasons:async()=>["2026-11"],api:async q=>{window.calls.push(q.action);return {revision:1,rules,eligibility:{},organizerConfirmed:true,evidence:e,preview:rafflePreview(e,rules,{}),witness:"w"}}});v.open();
  });
  const cards=page.locator(".goldpass-compact-player:visible");await cards.first().waitFor();assert.equal(await page.getByLabel("Vorlage",{exact:true}).isVisible(),true);assert.equal(await page.getByLabel("Lose je Angriff",{exact:true}).isVisible(),true);assert.equal(await page.getByLabel("Bonus je 1★-Angriff",{exact:true}).isVisible(),false);assert.equal(await cards.count(),8);assert.match(await page.locator("main").innerText(),/420 Lose insgesamt/);
  for(const [width,height] of [[320,700],[390,844],[1366,768],[1920,1080],[3440,1440]]){
   await page.setViewportSize({width,height});const geo=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+2,cols:getComputedStyle(document.querySelector(".goldpass-compact-grid")).gridTemplateColumns.split(" ").length,setupCols:getComputedStyle(document.querySelector(".goldpass-setup-grid")).gridTemplateColumns.split(" ").length,actionGap:document.querySelector(".goldpass-participant-panel>h3").getBoundingClientRect().top-document.querySelector(".goldpass-actions .actions").getBoundingClientRect().bottom,statusGap:document.querySelector(".goldpass-actions .actions").getBoundingClientRect().top-document.querySelector(".goldpass-actions>.statusline").getBoundingClientRect().bottom}));assert.equal(geo.overflow,false,JSON.stringify({width,geo}));assert.ok(geo.actionGap>=32&&geo.statusGap>=10,JSON.stringify({width,geo}));if(width<=390){assert.equal(geo.cols,1);assert.equal(geo.setupCols,1)}if(width>=1366){assert.ok(geo.cols>=2,JSON.stringify({width,geo}));assert.equal(geo.setupCols,2)}
  }
  await page.getByRole("navigation",{name:"Teilnehmerseiten"}).getByRole("button",{name:"Weiter"}).click();assert.match(await page.locator(".goldpass-list-pager").innerText(),/Seite 2 von 3/);
  await page.getByRole("searchbox",{name:"Spieler suchen"}).fill("Spieler 20");assert.equal(await cards.count(),1);await cards.first().getByLabel("Ausschließen",{exact:true}).check();assert.match(await page.locator("main").innerText(),/400 Lose insgesamt/);
  await page.getByRole("combobox",{name:"Teilnehmer filtern"}).selectOption("eligible");assert.equal(await cards.count(),0);assert.match(await page.locator(".goldpass-list-pager").innerText(),/Keine passenden Spieler/);assert.deepEqual(await page.evaluate(()=>window.calls),["read"]);assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
