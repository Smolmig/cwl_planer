"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium,webkit}=require("playwright"),engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const root=path.resolve(__dirname,".."),id="f4260000-0000-4000-8000-000000000007";
const metrics=[["donations",3600],["cwAttacks",8],["raidCompletedWeekends",3],["rankedAttacks",60],["homeAttacks",100],["clanGamesPoints",4000]];
const ref=i=>(i+1).toString(16).padStart(24,"0");
const fixture=()=>({schemaVersion:1,title:"United Fighters · Grind Test",start:"2026-12-10",end:"2027-01-06",refreshedAt:new Date().toISOString(),rules:metrics.map(([metric,minimum])=>({metric,minimum})),totalTickets:100,participants:Array.from({length:50},(_,i)=>({id:ref(i),name:i===0?"Alpha mit einem sehr langen Spielernamen":i===1?"Beta <script>":"Spieler "+i,status:i<20?"qualified":"unknown",tickets:i<20?5:0,checks:metrics.map(([metric,minimum],j)=>({metric,minimum,value:i===49?null:i<20&&j<5?minimum:Math.floor(minimum/2),status:i<20&&j<5?"met":"unknown",coverage:"lower_bound"})),qualification:{optionalMet:i<20?5:0,minimumOptionalCategories:4,baseTickets:i<20?4:0,bonusTickets:i<20?1:0,bonusPending:false},sources:{battle:{lastObservedAt:"2026-12-10T12:00:00Z",quality:"partial"},games:{lastObservedAt:null}}}))});
test("Standalone Grind browser: 50 players, responsive layout, remembered choice, anonymous RPC and revocation",{timeout:90000},async()=>{
 const b=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await b.newPage({viewport:{width:390,height:844},serviceWorkers:"block"}),errors=[],requests=[];let data=fixture(),networkError=false;
  page.on("pageerror",e=>errors.push(e.message));
  const assets={"grind.html":"text/html","grind-public.css":"text/css","grind-public-app.mjs":"text/javascript","grind-public-view.mjs":"text/javascript"};
  await page.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.hostname==="grind.test"){
    const file=u.pathname.slice(1);return assets[file]?route.fulfill({contentType:assets[file],body:fs.readFileSync(path.join(root,file),"utf8")}):route.abort();
   }
   if(u.pathname==="/rest/v1/rpc/cwl_grind_public_read"){
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"apikey,content-type","access-control-allow-methods":"POST, OPTIONS"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    assert.equal(req.method(),"POST");assert.deepEqual(req.postDataJSON(),{p_public:id});assert.ok(req.headers().apikey.startsWith("sb_publishable_"));assert.equal(req.headers().authorization,undefined);
    requests.push(req.url());return route.fulfill({status:networkError?503:200,headers,contentType:"application/json",body:JSON.stringify(networkError?{error:"fixture"}:data)});
   }
   return route.abort();
  });
  const url="https://grind.test/grind.html#event="+id;
  await page.goto(url);await page.locator(".people .card").first().waitFor();
  assert.equal(await page.locator(".people .card").count(),50);
  await page.locator(".people button").first().click();await page.locator(".mine .card").waitFor();
  assert.match(await page.locator(".mine").innerText(),/Alpha/);
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const [width,height] of [[320,700],[390,844],[430,932],[1366,768],[1920,1080],[3440,1440]]){
   await page.setViewportSize({width,height});
   const geo=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+2,cols:getComputedStyle(document.querySelector(".people")).gridTemplateColumns.split(" ").length}));
   assert.equal(geo.overflow,false,JSON.stringify({width,geo}));assert.ok(width<=430?geo.cols===1:geo.cols>=2,JSON.stringify({width,geo}));
   if(dir)await page.screenshot({path:path.join(dir,"grind-public-"+width+".png")});
  }
  await page.locator(".mine details summary").click();
  await page.locator("#grind-search").fill("beta");assert.equal(await page.locator(".people .card").count(),1);
  await page.getByRole("button",{name:"Aktualisieren",exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("main").getAttribute("aria-busy")==="false");
  assert.equal(await page.locator(".mine details").getAttribute("open"),"");
  assert.equal(await page.locator("#grind-search").inputValue(),"beta");
  await page.reload();await page.locator(".mine .card").waitFor();assert.match(await page.locator(".mine").innerText(),/Alpha/);
  networkError=true;await page.getByRole("button",{name:"Aktualisieren",exact:true}).click();await page.getByText("Fortschrittsstand möglicherweise veraltet.",{exact:false}).waitFor();assert.match(await page.locator(".mine").innerText(),/Alpha/);
  networkError=false;data=null;await page.getByRole("button",{name:"Aktualisieren",exact:true}).click();await page.getByText("Dieser Eventlink ist nicht verfügbar oder wurde deaktiviert.").waitFor();assert.equal(await page.locator(".card").count(),0);
  assert.ok(requests.length>=4);assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
