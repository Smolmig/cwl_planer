"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright"),root=path.resolve(__dirname,"..");
const engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const app=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const allowed=new Set(["cloud-app.html","cwl-planning-core.js","cwl-plan-rules.js","cwl-strategic-pilot-view.mjs","cwl-strategic-pilot-controller.mjs","cwl-strategic-pilot-model.mjs","cwl-strategic-pilot.mjs","cwl-strategic-rest.mjs","cwl-strategic-repair.mjs","cwl-strategic-experiment.mjs","cwl-strategic-history-adapter.mjs","cwl-strategic-daily.mjs","cwl-strategic-targets.mjs","cwl-strategic-presentation.mjs"]);
test("integrated pilot in actual Cloud shell: real core, responsive themes, same-clan refresh, late-response isolation",{timeout:120000},async()=>{
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(!allowed.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});res.end(name==="cloud-app.html"?app:fs.readFileSync(path.join(root,name)));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(12000);
  const errors=[],remote=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>{if(!r.request().url().startsWith("http://127.0.0.1:")){remote.push(r.request().url());return r.abort()}return r.continue()});
  const abc="0289PYLQGRJCUV",tag=i=>"#P"+abc[Math.floor(i/13)%13]+abc[i%13];
  const profile={id:"pilot-browser",name:"Testclan",config:{slots:15,days:7},members:Array.from({length:18},(_,i)=>({id:"p"+i,name:i===0?"Sehr langer Spielername ★ "+("X".repeat(20)):"Testspieler "+(i+1),playerTag:tag(i+10),townHall:19,participating:true,statuses:Array(7).fill("auto")})),archivedMembers:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),dayGoals:Array.from({length:7},()=>({townHall:{},strength:{}})),archives:[]};
  await page.addInitScript(p=>localStorage.setItem("cwl_planer_mobile_v9",JSON.stringify({version:9,dataVersion:9,activeProfileId:p.id,profiles:[p]})),profile);
  await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.evaluate(async profile=>{
   const {createStrategicPilotView}=await import("/cwl-strategic-pilot-view.mjs");
   const {preparePilotInput,buildPilotPreview}=await import("/cwl-strategic-pilot.mjs");
   const currentPlan=window.CWLPlanningCore.planCwl({members:profile.members,slots:15,days:7}).dayPlans;
   window.__pilotProfile=profile;
   window.__pilotBefore=JSON.stringify(profile);
   window.__pilotStorage=localStorage.getItem("cwl_planer_mobile_v9");
   window.__pilotContext={key:"clan-a",token:"rev1",phase:"roster",ready:true,role:"owner",clanTag:"#P02",slots:15,days:7,candidates:profile.members.map(m=>({id:m.id,tag:m.playerTag,name:m.name,fixed:false}))};
   window.__pilotDelay=false;
   window.__pilot=createStrategicPilotView({anchor:document.getElementById("planCwlSeasonEntry"),getContext:()=>window.__pilotContext,load:async(mode,c,draft)=>{
    if(window.__pilotDelay)await new Promise(r=>window.__pilotResolve=r);
    const now=Date.now(),input=preparePilotInput({context:c,profile,currentPlan,draft});
    return buildPilotPreview({input,history:{kind:"current_snapshot_war_start_proxy",asOf:now,facts:[],obligations:[],audit:{}},mode,planStandard:window.CWLPlanningCore.planCwl,now});
   }});
   document.body.classList.add("cloud-mode");
  },profile);
  const entry=page.locator("#planStrategicPilot"),calculate=page.locator("#strategicPilotCalculate");
  await entry.locator(":scope > summary").click();await calculate.click();
  await page.getByText("Kadervergleich",{exact:true}).waitFor();
  assert.match(await entry.innerText(),/18 Spieler mit offener Teilnahme/);
  assert.match(await entry.innerText(),/Noch benötigte Zusagen.*15/s);
  assert.doesNotMatch(await entry.innerText(),/-15/);
  assert.match(await entry.innerText(),/Annahme: 15 gegen 15 · 7 Kriegstage/);
  await page.locator("#strategicPilotDetails > summary").click();
  assert.equal(await entry.locator("tbody tr").count(),18);
  await entry.getByLabel("Spieler filtern").selectOption("review");
  assert.equal(await entry.locator("tbody tr").count(),18);
  await page.evaluate(()=>window.__pilot.sync());
  assert.equal(await page.locator("#strategicPilotDetails").evaluate(n=>n.open),true);
  assert.equal(await entry.getByLabel("Spieler filtern").inputValue(),"review");
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const width of [320,390,430,1366,1440]){
   await page.setViewportSize({width,height:900});
   for(const theme of ["arena","dark","light","cyber","cyberlight"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    assert.ok(await entry.evaluate(n=>n.scrollWidth<=n.clientWidth+2),"pilot overflow "+width+" "+theme);
    const contrast=await entry.locator("select").evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>{const s=getComputedStyle(n);const lum=c=>{const rgb=c.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);return rgb?.length===3?rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0):null};const a=lum(s.color),b=lum(s.backgroundColor);return {appearance:s.appearance,ratio:a===null||b===null?0:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)}}));
    assert.ok(contrast.length&&contrast.every(c=>c.appearance==="none"&&c.ratio>=4.5),"select appearance or contrast "+width+" "+theme+" "+JSON.stringify(contrast));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),"app overflow "+width+" "+theme);
    if(dir&&["arena","dark"].includes(theme)){await entry.evaluate(n=>{const top=n.getBoundingClientRect().top+scrollY;const header=document.querySelector(".topbar")?.getBoundingClientRect().height||0;scrollTo(0,Math.max(0,top-header-8))});await page.screenshot({path:path.join(dir,"strategic-integrated-"+theme+"-"+width+".png")});}
   }
  }
  await entry.getByText("Teilnahme erfassen (optional)",{exact:true}).click();
  const participant=entry.getByLabel("Teilnehmer suchen");
  await participant.fill("Testspieler 2");await entry.getByLabel("Teilnahme Testspieler 2 "+profile.members[1].playerTag,{exact:true}).selectOption("yes");
  await participant.fill("Testspieler 3");await entry.getByLabel("Teilnahme Testspieler 3 "+profile.members[2].playerTag,{exact:true}).selectOption("no");
  await entry.getByLabel("Angenommene Kriegstage").selectOption("5");await calculate.click();
  await page.getByText("Kadervergleich",{exact:true}).waitFor();assert.match(await entry.innerText(),/Eine Absage wurde nur für diesen Entwurf berücksichtigt/);
  assert.match(await entry.innerText(),/5 Kriegstage/);assert.match(await entry.innerText(),/16 Spieler mit offener Teilnahme/);
  await entry.getByLabel("CWL-Format").selectOption("30");await calculate.click();
  await page.getByText("Entwurf noch nicht möglich",{exact:true}).waitFor();
  assert.match(await entry.innerText(),/30 Plätze.*17 mögliche Teilnehmer/);
  await entry.getByLabel("CWL-Format").selectOption("15");
  await page.evaluate(()=>{window.__pilotDelay=true});await calculate.click();
  await page.getByText("Vorschau wird berechnet …",{exact:true}).waitFor();
  await page.evaluate(()=>{window.__pilotContext=null;window.__pilot.sync();window.__pilotResolve()});
  await entry.waitFor({state:"hidden"});assert.doesNotMatch(await entry.textContent(),/Testspieler|Sehr langer Spielername/);
  await page.evaluate(()=>{window.__pilotContext={key:"clan-b",token:"rev2",phase:"roster",ready:false,role:"vice",clanTag:"#P08",slots:15,days:7};window.__pilot.sync()});
  await entry.locator(":scope > summary").click();assert.equal(await calculate.isDisabled(),true);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.__pilotProfile)===window.__pilotBefore&&localStorage.getItem("cwl_planer_mobile_v9")===window.__pilotStorage),true);
  // Real members host: same single panel, no second copy of plan controls.
  await page.evaluate(()=>{window.__pilotDelay=false;window.__pilotContext={...window.__pilotContext,key:"clan-c",ready:true,candidates:window.__pilotProfile.members.map(m=>({id:m.id,tag:m.playerTag,name:m.name,fixed:false}))};window.__pilot.relocate(document.getElementById("membersStrategicAnchor"));window.__pilot.sync()});
  assert.equal(await entry.evaluate(n=>n.closest(".view")?.id),"view-members");
  assert.equal(await page.locator("#strategicPilotCalculate").count(),1);
  assert.match(await entry.locator(":scope > summary").textContent(),/Kaderempfehlungen/);
  const overview=page.locator("#membersOverviewPanel");
  await page.locator('.navbtn[data-view="members"]').click();
  assert.equal(await page.locator('.navbtn[data-view="members"]').evaluate(n=>n.classList.contains("active")),true);
  assert.equal(await overview.isVisible(),true);
  const listTab=page.locator("#membersOverviewTab"),rosterTab=page.locator("#membersRosterTab");
  await rosterTab.click();await overview.waitFor({state:"hidden"});assert.equal(await rosterTab.getAttribute("aria-pressed"),"true");
  await listTab.click();await overview.waitFor({state:"visible"});assert.equal(await listTab.getAttribute("aria-pressed"),"true");
  await rosterTab.click();await overview.waitFor({state:"hidden"});
  for(const width of [390,1440]){
   await page.setViewportSize({width,height:844});await page.evaluate(()=>document.documentElement.dataset.theme="arena");
   const steps=entry.locator("[data-roster-step]");
   await steps.filter({hasText:"Konfiguration"}).click();
   await steps.filter({hasText:"Teilnahme"}).click();
   await entry.getByLabel("Teilnehmer suchen").fill("Testspieler 2");
   await entry.getByLabel("Teilnahme Testspieler 2 "+profile.members[1].playerTag,{exact:true}).selectOption("yes");
   assert.equal(await entry.locator(".strategic-roster-controls").isVisible(),false,"participation is a dedicated step");
   if(dir)await page.screenshot({path:path.join(dir,"roster-step-participation-"+width+".png")});
   await steps.filter({hasText:"Konfiguration"}).click();
   assert.match(await entry.locator(".strategic-participation-count").innerText(),/1 zugesagt/);
   if(dir)await page.screenshot({path:path.join(dir,"roster-step-config-"+width+".png")});
   await calculate.click();await entry.getByText("Kadervergleich",{exact:true}).waitFor();
   assert.equal(await steps.filter({hasText:"Ergebnis"}).getAttribute("aria-pressed"),"true");
   assert.equal(await entry.locator("#strategicPilotDetails").evaluate(n=>n.open),true);
   assert.equal(await entry.locator("tbody tr").count(),18);
   assert.equal(await entry.locator("#strategicPilotDetails > summary").isVisible(),false);
   if(width===390){
    assert.equal(await entry.locator(".strategic-roster-controls").isVisible(),false,"mobile results replace the form");
    const visible=await entry.locator("tbody tr").first().evaluate(n=>{const r=n.getBoundingClientRect(),nav=document.querySelector(".bottomnav")?.getBoundingClientRect();return {top:r.top,bottom:r.bottom,limit:nav&&nav.top>0?nav.top:innerHeight}});
    assert.ok(visible.top<visible.limit-20,"first result row must be visible after calculate, no extra scrolling "+JSON.stringify(visible));
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),"roster workflow overflow "+width);
   if(dir)await page.screenshot({path:path.join(dir,"roster-step-result-"+width+".png")});
   if(width===390){
    await entry.locator("[data-roster-back]").click();await overview.waitFor({state:"visible"});
    assert.equal(await listTab.getAttribute("aria-pressed"),"true");
    assert.equal(await listTab.evaluate(n=>document.activeElement===n),true);
    await rosterTab.click();await overview.waitFor({state:"hidden"});
    assert.equal(await steps.filter({hasText:"Ergebnis"}).getAttribute("aria-pressed"),"true","return to the roster does not discard the preview");
   }
  }
  await page.evaluate(()=>{window.__pilotContext={...window.__pilotContext,key:"shared-participation",sharedParticipation:true,sharedMode:"performance",automatic:true,canSetMode:true};window.__pilot.sync()});
  await rosterTab.click();await overview.waitFor({state:"hidden"});
  assert.equal(await entry.locator('[data-roster-step="participation"]').isVisible(),false);
  assert.equal(await entry.locator("[data-roster-back]").isVisible(),false);
  assert.match(await entry.locator(".strategic-participation-count").innerText(),/18 dabei/);
  assert.equal(await entry.locator("#strategicAutoToggle").getAttribute("aria-checked"),"true");
  assert.match(await entry.locator(".strategic-auto-status").innerText(),/Berechnung auf dem Server/);
  if(dir)await page.screenshot({path:path.join(dir,"shared-roster-config-1440.png")});
  await calculate.click();await entry.getByText("Kadervergleich",{exact:true}).waitFor();
  assert.match(await entry.innerText(),/Geplante Reserve/);
  assert.doesNotMatch(await entry.innerText(),/Zusagen fehlen/);
  await entry.locator('[data-roster-step="config"]').click();
  await entry.locator("#strategicSharedMembers").click();await overview.waitFor({state:"visible"});
  await page.evaluate(()=>{window.__pilotContext=null;window.__pilot.sync()});await overview.waitFor({state:"visible"});
  assert.deepEqual(errors,[]);
  // External assets may be blocked by this synthetic shell; no real backend.
  assert.ok(remote.every(url=>!url.includes("supabase.co")));
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});


test("Goldpass workspace in actual Cloud shell: tabs, responsive presets, isolated test draws and confirmation",{timeout:120000},async()=>{
 const files=new Set(["cloud-app.html","clan-management-core.js","clan-management-missed-core.js","clan-management-cw-core.js","clan-management-cw-view.js","cwl-deployment-filters.js","cwl-plan-whatif.js","cwl-planning-core.js","cwl-plan-rules.js","cwl-goldpass-view.mjs","cwl-goldpass-core.mjs","cwl-raffle-reveal.mjs","cwl-live-core.mjs","cwl-activity-campaign-view.mjs","cwl-activity-campaign.mjs","cwl-activity-raffle-core.mjs","cwl-grind-qualification.mjs"]);
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(!files.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});res.end(fs.readFileSync(path.join(root,name)));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});page.setDefaultTimeout(12000);
  const errors=[],remote=[];page.on("pageerror",e=>errors.push(e.message));
  page.on("response",r=>{if(r.status()>=400&&/goldpass|activity|raffle|grind-qualification|cwl-live-core/.test(r.url()))errors.push(r.status()+" "+r.url())});
  await page.route("**/*",r=>{if(!r.request().url().startsWith("http://127.0.0.1:")){remote.push(r.request().url());return r.abort()}return r.continue()});
  await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{
   const {DEFAULT_RAFFLE_RULES,rafflePreview}=await import("/cwl-goldpass-core.mjs");
   const players=Array.from({length:15},(_,i)=>({tag:"#P"+["02","08","09","0P","0Y","0L","0Q","0G","0R","0J","0C","0U","0V","20","22"][i],name:i===0?"Sehr langer Spielername ★ United Fighter":"Testspieler "+(i+1),appearances:5,attacks:5,stars:15,one:0,two:0,three:5,missed:0}));
   const evidence={season:"2026-11",complete:true,warCount:5,ended:5,players};
   let cwl={revision:1,rules:{...DEFAULT_RAFFLE_RULES},eligibility:Object.fromEntries(players.map(p=>[p.tag,{discord:true}])),organizerConfirmed:true};
   const pool=players.slice(0,3).map(p=>({tag:p.tag,name:p.name}));
   let grind={id:"fixture-campaign",title:"November Grind",start:"2026-11-01",end:"2026-11-10",today:"2026-11-11",revision:1,rules:[{metric:"donations",minimum:1000}],decisions:{},ready:true,qualified:3,unknown:0,pool,rows:pool.map(p=>({...p,status:"qualified",discord:true,checks:[{metric:"donations",minimum:1000,value:1800,status:"met"}]})),witness:"grind-witness"};
   window.__goldCalls=[];window.__goldOwner=true;
   const cwlResponse=()=>({...cwl,evidence,preview:rafflePreview(evidence,cwl.rules,cwl.eligibility),witness:"cwl-"+cwl.revision});
   window.CWLCloud={active:true,onLocalChange:()=>{},isOwner:()=>window.__goldOwner,hasApiClan:()=>true,getActiveClanId:()=>"fixture-clan",getActiveClanTag:()=>"#P02",getGoldpassSession:()=>1,getActivitySession:()=>1,
    goldpassSeasons:async()=>["2026-11"],
    goldpassRequest:async q=>{
     window.__goldCalls.push("cwl:"+q.action);
     if(q.action==="save")cwl={...cwl,revision:cwl.revision+1,rules:q.rules,eligibility:q.eligibility,organizerConfirmed:q.organizerConfirmed};
     if(q.action==="draw"){const p=cwlResponse();if(q.expectedWitness!==p.witness)throw Error("witness");cwl={...cwl,revision:cwl.revision+1,official:{version:1,winnerName:p.preview.rows[0].name,winnerTag:p.preview.rows[0].tag,drawnAt:"2026-11-27T12:00:00Z",rules:p.rules,evidence,preview:p.preview,witness:p.witness,ticket:0}}}
     return cwlResponse();
    },
    activityCampaignRequest:async q=>{
     window.__goldCalls.push("grind:"+q.action);
     if(q.action==="capabilities")return {timedAvailable:window.__timedGrind===true};
     if(q.action==="list")return [grind];
     if(q.action==="draw"){if(q.witness!==grind.witness)throw Error("witness");grind={...grind,revision:2,official:{winner:pool[0],pool,ticket:0,rows:grind.rows,witness:grind.witness,rules:grind.rules}}}
     return grind;
    }};
   document.body.classList.add("cloud-mode");
   document.querySelector('[data-more-action="goldpass"]').hidden=false;
  });
  await page.locator('.navbtn[data-view="more"]').click();
  await page.locator('[data-more-action="goldpass"]').click();
  const cwl=page.locator("#view-goldpass"),grind=page.locator("#view-activity-goldpass");
  const cwlBtn=name=>cwl.getByRole("button",{name,exact:true}),grindBtn=name=>grind.getByRole("button",{name,exact:true});
  const preset=cwl.locator('select:has(option[value="october"])');
  const advanced=cwl.getByText("Weitere Losregeln",{exact:true});
  const secondary=cwl.getByLabel("Bonus je 1★-Angriff",{exact:true});
  await cwlBtn("Empfohlene Regel verwenden").waitFor();
  assert.equal(await preset.isVisible(),true,"template directly visible");assert.equal(await secondary.isVisible(),false,"advanced weights initially collapsed");
  await advanced.click();assert.equal(await secondary.isVisible(),true);
  try{await preset.waitFor()}catch(e){throw Error("Goldpass did not render: "+JSON.stringify({active:await cwl.evaluate(n=>n.classList.contains("active")),content:await cwl.locator("#goldpassContent").textContent(),calls:await page.evaluate(()=>window.__goldCalls),errors}),{cause:e})}
  await preset.selectOption("october");
  assert.match(await cwl.innerText(),/75 Lose insgesamt/);
  assert.equal(await cwlBtn("Offiziell ziehen").isDisabled(),true);
  const count=()=>page.evaluate(()=>window.__goldCalls.filter(x=>/:(save|create|draw|discord)$/.test(x)));
  await cwlBtn("Testziehung starten").click();await cwl.locator("[data-raffle-winner]").getByText("TESTZIEHUNG – UNVERBINDLICH",{exact:true}).waitFor({state:"visible"});assert.equal(await cwl.locator("[data-raffle-animation]").isVisible(),false);assert.deepEqual(await count(),[]);
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  async function check(view,name){
   for(const width of [320,390,430,1366,1440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["arena","dark","light"]){
     await page.evaluate(t=>{document.documentElement.dataset.theme=t;scrollTo(0,0)},theme);
     assert.ok(await view.evaluate(n=>n.scrollWidth<=n.clientWidth+2),name+" view overflow "+width+" "+theme);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),name+" app overflow "+width+" "+theme);
     const controls=await view.locator("select,input:not([type=checkbox])").evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>{
      const s=getComputedStyle(n),lum=c=>{const a=c.match(/\d+(?:\.\d+)?/g)?.slice(0,3).map(Number);return a?.length===3?a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0):null};
      const a=lum(s.color),b=lum(s.backgroundColor);return {height:n.getBoundingClientRect().height,ratio:a===null||b===null?0:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),scheme:s.colorScheme};
     }));
     assert.ok(controls.length&&controls.every(c=>c.height>=43&&c.ratio>=4.5&&c.scheme===(theme==="light"?"light":"dark")),name+" control styling "+width+" "+theme+" "+JSON.stringify(controls));
     if(dir&&["arena","dark"].includes(theme)){
      await page.screenshot({path:path.join(dir,"goldpass-"+name+"-"+theme+"-"+width+".png")});
      const section=view.getByRole("heading",{name:name==="cwl"?"Teilnehmer & Gewinnchancen":"Zielvorlagen",exact:true});
      await section.evaluate(n=>{const y=n.getBoundingClientRect().top+scrollY;const header=document.querySelector(".topbar")?.getBoundingClientRect().height||0;scrollTo({top:Math.max(0,y-header-8),behavior:"instant"})});
      await page.screenshot({path:path.join(dir,"goldpass-detail-"+name+"-"+theme+"-"+width+".png")});
     }
    }
   }
  }
  // Full motion in the real Cloud shell, without an official draw RPC.
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await cwlBtn("Testziehung starten").click();
  const running=cwl.locator("[data-raffle-animation]");
  const winner=cwl.locator("[data-raffle-winner]");
  await running.waitFor({state:"visible"});
  assert.equal(await winner.isVisible(),false);
  assert.equal(await running.locator(".draw-track").evaluate(n=>getComputedStyle(n).animationDuration),"8.2s");
  assert.equal(await running.locator(".draw-tile").count(),40);
  // Re-enter via the actual shell entry point; the public access wrapper only exposes accessChanged.
  await page.evaluate(()=>openGoldpassPreview());
  assert.equal(await running.isVisible(),true,"reopening the current workspace must not cut off animation");
  await running.locator(".draw-stage.settled").waitFor({state:"visible"});
  const distance=await running.locator(".draw-stage").evaluate(n=>{
   const a=n.getBoundingClientRect(),b=n.querySelector(".draw-tile.is-selected").getBoundingClientRect();
   return Math.abs((a.left+a.right-b.left-b.right)/2);
  });
  assert.ok(distance<2,"real Cloud shell centers actual winning ticket");
  if(dir)await page.screenshot({path:path.join(dir,"goldpass-cloud-reel-390.png")});
  await winner.waitFor({state:"visible"});
  assert.match(await winner.innerText(),/Gewinnlos \d+ von 75/);
  if(dir)await page.screenshot({path:path.join(dir,"goldpass-cloud-winner-390.png")});
  assert.deepEqual(await count(),[]);
  await page.emulateMedia({reducedMotion:"reduce"});
  await check(cwl,"cwl");
  await cwlBtn("Grind-Verlosung").click();await grindBtn("Testen").waitFor();
  // Wait for the list request to finish rather than relying on timing.
  await grind.locator('select').waitFor();
  // Timed form geometry in the actual Cloud shell, including WebKit native controls.
  // Inject timed capability only for this draft. No server writes.
  await page.evaluate(()=>{window.__timedGrind=true});
  await grindBtn("Kampagnen aktualisieren").click();
  await grindBtn("Neue Verlosung").click();
  assert.equal(await grind.locator(".grind-saved-picker").count(),0);
  const timedForm=grind.locator(".grind-owner-period");
  // The actual capability adapter is exercised below; existing fixture fallback
  // is covered by the separate legacy-date test.
  await timedForm.waitFor();
  await grind.getByLabel("Startzeit",{exact:true}).waitFor();
  for(const width of [320,360,375,390,430,768,1366,1920]){
   await page.setViewportSize({width,height:844});
   await page.waitForFunction(w=>innerWidth===w,width);
   const geometry=await timedForm.evaluate(form=>{
    const f=form.getBoundingClientRect(),items=[...form.querySelectorAll("input")].map(e=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,parentLeft:p.left,parentRight:p.right}});
    return {f:{left:f.left,right:f.right},items};
   });
   assert.equal(geometry.items.length,5);
   for(const a of geometry.items)assert.ok(a.left>=a.parentLeft-1&&a.right<=a.parentRight+1&&a.right<=geometry.f.right+1,JSON.stringify({width,a,geometry}));
   for(let i=0;i<geometry.items.length;i++)for(let j=i+1;j<geometry.items.length;j++){const a=geometry.items[i],b=geometry.items[j];assert.ok(Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1,"overlap "+width+" "+i+" "+j)}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),"timed form overflow "+width);
   assert.deepEqual(await timedForm.locator(".grind-period-heading").allTextContents(),["Eventbeginn","Eventende"]);
   if(dir&&[320,390,1366].includes(width))await grind.locator("#activityGoldpassContent").screenshot({path:path.join(dir,"grind-timed-owner-"+width+".png")});
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>{window.__timedGrind=false});
  await grindBtn("Entwurf verwerfen").click();
  await grind.locator(".grind-saved-picker").waitFor({state:"visible"});
  await grindBtn("Kampagnen aktualisieren").click();
  await grindBtn("Testen").click();await grind.getByText("Testmodus · nur Beispieldaten",{exact:true}).waitFor();
  await grind.getByLabel("Start",{exact:true}).evaluate(e=>{e.value="2026-12-01";e.dispatchEvent(new Event("change"))});
  await grind.getByLabel("Ende (einschließlich)",{exact:true}).evaluate(e=>{e.value="2026-12-31";e.dispatchEvent(new Event("change"))});
  await grind.locator("[data-section=goals]").click();
  assert.equal(await grind.locator("[data-grind-panel=event]").isVisible(),false);
  await grindBtn("Aktiver Clan").click();
  assert.equal(await grind.getByLabel("Mindestziel Normale CW-Sterne").inputValue(),"21");
  await grind.getByLabel("Erwartete normale CWs (optional)").fill("1");
  assert.match(await grind.locator(".goldpass-estimate-warning").innerText(),/21 verlangt, maximal 6/);
  assert.equal(await grind.getByLabel("Mindestziel Normale CW-Sterne").inputValue(),"21");
  await grindBtn("Ausgewogener Grind").click();
  await grind.locator("[data-section=players]").click();
  await grindBtn("Testziehung starten").click();await grind.locator("[data-raffle-winner]").getByText("TESTZIEHUNG – UNVERBINDLICH",{exact:true}).waitFor({state:"visible"});assert.equal(await grind.locator("[data-raffle-animation]").isVisible(),false);
  assert.deepEqual(await count(),[]);
  assert.equal(await grindBtn("Verlosung anlegen").count(),0);
  await grind.locator("[data-section=goals]").click();
  await check(grind,"grind-test");
  // Unsaved CWL settings and sandbox remain independent across both real tabs.
  await grindBtn("CWL-Verlosung").click();
  assert.equal(await preset.inputValue(),"october");
  assert.equal(await preset.isVisible(),true,"legacy template remains directly visible");assert.equal(await secondary.isVisible(),false,"secondary weights remain collapsed");
  await cwlBtn("Regeln speichern").click();
  await cwl.getByText("Regeln gespeichert.",{exact:true}).waitFor();
  await cwlBtn("Offiziell ziehen").click();
  await page.locator("#inlineActionPanel").getByRole("button",{name:"Abbrechen",exact:true}).click();
  assert.deepEqual(await count(),["cwl:save"]);
  await cwlBtn("Offiziell ziehen").click();await page.locator("#inlineActionPanel").getByRole("button",{name:"Jetzt offiziell ziehen",exact:true}).click();
  await cwl.getByText("OFFIZIELLES ERGEBNIS",{exact:true}).waitFor();
  assert.equal(await cwlBtn("Offiziell ziehen").count(),0);
  await cwlBtn("Grind-Verlosung").click();await grindBtn("Test beenden").click();
  await grind.locator("select").waitFor();
  await grind.locator('select:has(option[value="fixture-campaign"])').selectOption("fixture-campaign");
  await grind.locator("[data-section=players]").click();
  await grindBtn("Gewinner offiziell ziehen").waitFor();
  await grindBtn("Gewinner offiziell ziehen").click();
  await page.locator("#inlineActionPanel").getByRole("button",{name:"Abbrechen",exact:true}).click();
  assert.deepEqual(await count(),["cwl:save","cwl:draw"]);
  await grindBtn("Gewinner offiziell ziehen").click();await page.locator("#inlineActionPanel").getByRole("button",{name:"Gewinner ziehen",exact:true}).click();
  await grind.getByText("OFFIZIELLES ERGEBNIS",{exact:true}).waitFor();
  assert.equal(await grindBtn("Gewinner offiziell ziehen").count(),0);
  assert.deepEqual(await count(),["cwl:save","cwl:draw","grind:draw"]);
  await page.evaluate(()=>{window.__goldOwner=false;window.CWLGoldpassPreview.accessChanged(null);window.CWLActivityGoldpass.accessChanged(null)});
  assert.equal(await page.locator("#goldpassContent").textContent(),"");assert.equal(await page.locator("#activityGoldpassContent").textContent(),"");
  assert.deepEqual(errors,[]);assert.ok(remote.every(url=>!url.includes("supabase.co")));
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});


test("manual recompute in actual Cloud shell: separate read and write, old result stays visible, responsive status panel", {timeout:90000}, async()=>{
 const sync=fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8");
 const start=sync.indexOf("function createManualRecomputeController("),end=sync.indexOf("const manualRecompute=createManualRecomputeController",start);
 const renderStart=sync.indexOf(" render:({visible,disabled,label,message})=>{",end),renderEnd=sync.indexOf("\n});",renderStart);
 assert.ok(start>=0&&end>start&&renderStart>end&&renderEnd>renderStart,"production controller and DOM adapter exist");
 const sources={controller:sync.slice(start,end),render:sync.slice(renderStart,renderEnd).trim().replace(/^render:/,"")};
 const files=new Set(["cloud-app.html","cwl-planning-core.js","cwl-plan-rules.js","cwl-live-core.mjs","clan-management-core.js","clan-management-missed-core.js","clan-management-cw-core.js","clan-management-cw-view.js","cwl-deployment-filters.js","cwl-plan-whatif.js"]);
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(!files.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});
  res.end(fs.readFileSync(path.join(root,name)));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"});page.setDefaultTimeout(10000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:")?r.continue():r.abort());
  await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.evaluate(({controller,render})=>{
   const $=id=>document.getElementById(id);
   const create=new Function(controller+"\nreturn createManualRecomputeController")();
   let manualRecompute;
   const adapter=eval("("+render+")");
   const ctx={key:"clan-a:4",clan:"clan-a",revision:4,cycle:"cycle-a",online:true,ready:true};
   window.__manualCtx=ctx;window.__manualCalls=[];window.__manualRefreshes=0;window.__manualReads=0;window.__manualTime=100000;
   manualRecompute=create({
    context:()=>window.__manualCtx,
    rpc:(name,args)=>new Promise(resolve=>window.__manualCalls.push({name,args,resolve})),
    render:adapter,refresh:()=>window.__manualRefreshes++,now:()=>window.__manualTime
   });
   window.__manual=manualRecompute;
   window.__manualReply=(i,data,error=null)=>window.__manualCalls[i].resolve({data,error});
   const profile=window.CWLLegacy.getProfile();profile.config.strategicAuto=true;
   window.CWLCloud={active:true,getAutomaticAssignmentActivity:()=>({state:"available",checkedAt:Date.now()}),refreshAutomaticAssignment:()=>window.__manualReads++};
   document.body.classList.add("cloud-mode");
   const host=$("strategicPublishedStatus");host.hidden=false;host.dataset.planStatus="published";
   $("strategicPublishedText").textContent="Intelligente Aufstellung aktiv · Ausgewogen";
   $("view-plan").dataset.livePlanView="days";
   window.CWLLegacy.updateStrategicActivity();
   void manualRecompute.poll();
  },sources);
  const panel=page.locator("#strategicPublishedStatus"),manual=page.locator("#strategicManualRecompute"),button=page.locator("#strategicManualButton"),status=page.locator("#strategicManualStatus"),read=page.locator("#strategicAssignmentRefresh");
  assert.equal(await manual.isVisible(),false,"manual control requires successful capability read");
  await page.evaluate(()=>window.__manualReply(0,null));
  await manual.waitFor({state:"visible"});assert.equal(await button.isEnabled(),true);
  assert.equal(await manual.evaluate(n=>n.parentElement.id),"strategicPublishedStatus","both actions share the explicit grid cell");
  const calls=()=>page.evaluate(()=>window.__manualCalls.map(({name,args})=>({name,args})));
  await read.click();assert.equal(await page.evaluate(()=>window.__manualReads),1);
  assert.equal((await calls()).length,1,"read action does not enqueue a recomputation");
  const original=await panel.locator("#strategicPublishedText").innerText();
  await button.click();assert.equal(await button.isDisabled(),true);
  await page.evaluate(()=>window.__manual.submit());assert.equal((await calls()).length,2,"duplicate click does not enqueue");
  assert.deepEqual((await calls())[1],{name:"cwl_request_strategic_recompute",args:{p_clan:"clan-a",p_revision:4,p_cycle:"cycle-a"}});
  const receipt={requestId:"req-a",revision:4,cycleId:"cycle-a"};
  await page.evaluate(r=>window.__manualReply(1,{...r,status:"queued"}),receipt);
  await page.waitForFunction(()=>window.__manualCalls.length===3);
  assert.match(await status.innerText(),/angefordert/);assert.equal(await button.isDisabled(),true);
  await page.evaluate(r=>window.__manualReply(2,{...r,status:"running"}),receipt);
  await page.waitForFunction(()=>document.getElementById("strategicManualStatus").textContent.includes("Server berechnet"));
  assert.equal(await panel.locator("#strategicPublishedText").innerText(),original);
  assert.equal(await panel.getAttribute("data-plan-status"),"published");
  assert.equal(await page.locator("#strategicAssignmentTrack").isVisible(),false,"valid plan does not masquerade as pending standard fallback");
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const view of ["days","settings"]){
   await page.evaluate(v=>document.getElementById("view-plan").dataset.livePlanView=v,view);
   for(const width of [320,390,430,768,1024,1366,1920,3440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["arena","dark","light"]){
     await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
     const geometry=await manual.evaluate(n=>{
      const a=n.getBoundingClientRect(),b=n.parentElement.getBoundingClientRect(),btn=n.querySelector("button").getBoundingClientRect();
      return {within:a.width>0&&a.left>=b.left-2&&a.right<=b.right+2,scroll:n.scrollWidth<=n.clientWidth+2,touch:btn.height>=43};
     });
     assert.ok(geometry.within&&geometry.scroll&&geometry.touch,"manual panel geometry "+view+"/"+width+"/"+theme+" "+JSON.stringify(geometry));
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),"shell overflow "+view+"/"+width+"/"+theme);
     if(dir&&theme==="arena"&&[390,1366].includes(width))await panel.screenshot({path:path.join(dir,"manual-recompute-"+view+"-"+width+".png")});
    }
   }
  }
  await page.evaluate(()=>{window.__manualTime+=5000;void window.__manual.poll()});
  await page.waitForFunction(()=>window.__manualCalls.length===4);
  await page.evaluate(r=>window.__manualReply(3,{...r,status:"published"}),receipt);
  await page.waitForFunction(()=>window.__manualRefreshes===1);
  assert.match(await status.innerText(),/abgeschlossen/);assert.equal(await button.isEnabled(),true);
  assert.equal(await panel.locator("#strategicPublishedText").innerText(),original);
  // A stale response from a previous tenant must not display an old receipt.
  await page.evaluate(()=>{window.__manualTime+=16000;void window.__manual.poll()});
  await page.waitForFunction(()=>window.__manualCalls.length===5);
  await page.evaluate(()=>{window.__manualCtx=null;window.__manual.render()});
  await manual.waitFor({state:"hidden"});
  await page.evaluate(r=>window.__manualReply(4,{...r,status:"running"}),receipt);
  assert.equal(await manual.isVisible(),false);assert.equal(await page.evaluate(()=>window.__manualRefreshes),1);
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});


test("live day workspace adds context rail only on genuinely wide windows, keeps complete roster rows",{timeout:90000},async()=>{
 const liveSource=fs.readFileSync(path.join(root,"cwl-live.mjs"),"utf8");
 const navStart=liveSource.indexOf("function syncLivePlanningDisclosures("),navEnd=liveSource.indexOf("export function createCwlLive(",navStart);
 assert.ok(navStart>=0&&navEnd>navStart,"live workspace source boundaries");
 const navSource=liveSource.slice(navStart,navEnd).replace("export function syncLivePlanWorkspace","function syncLivePlanWorkspace");
 const files=new Set(["cwl-notification-view.mjs","cwl-notification-core.mjs","cwl-strategic-pilot-view.mjs","cwl-strategic-pilot-controller.mjs","cwl-strategic-pilot-model.mjs","cloud-app.html","cwl-planning-core.js","cwl-plan-rules.js","clan-management-core.js","clan-management-missed-core.js","clan-management-cw-core.js","clan-management-cw-view.js","cwl-deployment-filters.js","cwl-plan-whatif.js"]);
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(!files.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});res.end(fs.readFileSync(path.join(root,name)));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const page=await browser.newPage({viewport:{width:3440,height:1440}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:")?r.continue():r.abort());
  await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.evaluate(async navSource=>{
   const plan=document.getElementById("view-plan");
   const sync=new Function(navSource+"\nreturn syncLivePlanWorkspace")();
   const {createStrategicPilotView}=await import("/cwl-strategic-pilot-view.mjs");
   window.__wideContext={key:"wide-fixture",token:"rev1",phase:"daily",ready:true,role:"owner",clanTag:"#P02",slots:15,days:7,sharedMode:"balanced",automatic:true,canSetMode:true};
   window.__widePilot=createStrategicPilotView({anchor:document.getElementById("planCwlSeasonEntry"),getContext:()=>window.__wideContext,load:async()=>{throw Error("unexpected preview call")}});
   sync(plan,true,"wide-fixture");window.__widePilot.sync();
   document.body.classList.add("cloud-mode");
   const {createCwlNotificationView}=await import("/cwl-notification-view.mjs");
   const scope={account:"wide-account",clan:"wide-clan",role:"owner",epoch:1};
   window.__wideNotice=createCwlNotificationView({context:()=>scope,storage:localStorage});
   const event=id=>({id,actor_id:"other",event_type:"profile_updated",created_at:"2026-12-03T19:00:00Z",details:{spieleraenderungen:[{name:"Testspieler",felder:{fixed:[false,true]}}]}});
   const feed=events=>window.__wideNotice.accept({scope,epoch:scope.epoch,events,people:[{user_id:"other",display_name:"Vize"}],complete:true});
   feed([event(1)]);feed([event(2),event(1)]);
   for(const id of ["strategicPublishedStatus","strategicCalculationTimes","strategicAssignmentActivity","strategicManualRecompute","strategicAssignmentRefresh","planCwlSeasonEntry","mobileDaySwitcher"])document.getElementById(id).hidden=false;
   document.getElementById("strategicPublishedStatus").dataset.planStatus="published";
   document.getElementById("strategicPublishedText").textContent="Intelligente Aufstellung aktiv · Leistung";
   document.getElementById("strategicAssignmentActivityText").textContent="Serverstand geprüft: 21:07";
   document.getElementById("planCwlSeasonHint").textContent="Dezember 2026 · 8 Clans · 4 von 28 Paarungen";
   const tabs=document.getElementById("mobileDayTabs");
   tabs.replaceChildren(...Array.from({length:7},(_,i)=>{
    const tab=document.createElement("button");tab.type="button";tab.className="mobile-day-tab"+(i===0?" active":"");
    const no=document.createElement("span");no.className="day-no";no.textContent="Tag "+(i+1);
    const state=document.createElement("span");state.className="day-state";state.textContent=i===0?"Vorbereitung":"Geplant";
    tab.append(no,state);return tab;
   }));
   // Use actual shell and card classes; no connection or production data.
   const days=document.getElementById("planDays");days.replaceChildren();
   const day=document.createElement("article");day.className="card day-card";day.dataset.attackWorkspace="plan";
   const h=document.createElement("h3");h.textContent="Tag 1 · Vorbereitung";day.append(h);
   const lineup=document.createElement("div");lineup.className="lineup";day.append(lineup);days.append(day);
   window.__wideRoster=count=>{lineup.replaceChildren(...Array.from({length:count},(_,i)=>{
    const chip=document.createElement("div");chip.className="player-chip";chip.textContent=i===0?"Sehr langer Spielername – Test":"Spieler "+(i+1);
    const meta=document.createElement("div");meta.className="player-meta";meta.textContent="RH 19 · 3★ 86 % · 7 AG";chip.append(meta);
    const status=document.createElement("span");status.className="cwl-plan-state";status.textContent="✓ Bereits in Clash";chip.append(status);return chip
   }))};window.__wideRoster(15);
  },navSource);
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  // WebKit can process viewport/style changes across successive rendering
  // frames. Read settled geometry, not a transient layout during resize.
  const settleLayout=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  for(const [width,height,wide] of [[390,844,false],[1366,768,false],[1920,1080,false],[2560,1440,false],[2560,1080,true],[3440,1440,true],[3440,1800,false],[1999,900,false],[2000,900,true],[2100,900,true]]){
   await page.setViewportSize({width,height});
   for(const theme of ["arena","dark","light"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    await settleLayout();
    const result=await page.evaluate(()=>{
     const plan=document.getElementById("view-plan"),day=document.getElementById("planDays"),status=document.getElementById("strategicPublishedStatus"),season=document.getElementById("planCwlSeasonEntry"),switcher=document.getElementById("mobileDaySwitcher"),lineup=day.querySelector(".lineup");
     const r=n=>n.getBoundingClientRect(),parent=plan.parentElement,css=getComputedStyle(parent);
     // Container queries measure the fractional content box, not rounded
     // clientWidth. Record both actual query inputs and viewport metrics.
     return {areas:getComputedStyle(plan).gridTemplateAreas,width:r(plan).width,available:r(parent).width-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-parseFloat(css.borderLeftWidth)-parseFloat(css.borderRightWidth),viewport:[innerWidth,innerHeight],media:matchMedia("(min-width:2000px) and (min-aspect-ratio:2/1)").matches,container:css.containerName,dayLeft:r(day).left,dayRight:r(day).right,statusRight:r(status).right,seasonLeft:r(season).left,switcherLeft:r(switcher).left,cols:getComputedStyle(lineup).gridTemplateColumns.split(" ").length,overflow:document.documentElement.scrollWidth>innerWidth+3};
    });
    assert.equal(result.overflow,false,JSON.stringify({width,height,theme,result}));
    const context=JSON.stringify({width,height,theme,result});
    assert.equal(result.media,wide,context);
    assert.equal(result.container,"live-cwl",context);
    if(wide&&result.available>=1750){
     assert.match(result.areas,/"overview days season"/,context);
     assert.ok(result.statusRight<=result.dayLeft&&result.dayRight<=result.seasonLeft&&result.dayRight<=result.switcherLeft,JSON.stringify(result));
     assert.equal(result.cols,5);assert.ok(result.width>1600);
     const controls=await page.evaluate(()=>{
      const r=n=>n.getBoundingClientRect();
      const bounds=(host,selector)=>{const parent=document.getElementById(host),p=r(parent),cs=getComputedStyle(parent);return Array.from(parent.querySelectorAll(selector)).filter(n=>r(n).width>0&&r(n).height>0).map(n=>{const b=r(n);return {id:n.id||n.textContent,height:b.height,width:b.width,inside:b.left>=p.left-1&&b.right<=p.right+1,full:Math.abs(b.width-(parent.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)))<=2}})};
      return {season:bounds("planCwlSeasonEntry","button"),status:bounds("strategicPublishedStatus","button"),day:bounds("mobileDaySwitcher","button"),times:getComputedStyle(document.getElementById("strategicCalculationTimes")).gridTemplateColumns.split(" ").length};
     });
     assert.equal(controls.season.length,1);assert.equal(controls.status.length,2);
     assert.equal(controls.day.length,9);
     for(const c of [...controls.season,...controls.status,...controls.day])assert.ok(c.inside&&c.height>=43.5,JSON.stringify({width,height,theme,c}));
     for(const c of [...controls.season,...controls.status])assert.ok(c.full,JSON.stringify({width,height,theme,c}));
     assert.equal(controls.times,1);
     await page.evaluate(()=>window.__wideRoster(30));
     assert.equal(await page.locator("#planDays .lineup").evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(" ").length),6);
     await page.evaluate(()=>window.__wideRoster(15));
     if(dir&&theme==="arena")await page.screenshot({path:path.join(dir,"live-plan-ultrawide-"+width+"-"+height+".png")});
    }else{
     assert.doesNotMatch(result.areas,/"overview days season"/,context);
     if(width>=1366)assert.ok(result.width<=1601,JSON.stringify(result));
    }
    // The settings view must keep its own bounded layout even on a wide
    // window. Check a round-trip on the same DOM so hidden day controls
    // cannot leak into settings or stay hidden on return.
    if(theme==="arena"){
     await page.locator('#livePlanWorkspaceNav [data-live-plan-view="settings"]').click();
     await settleLayout();
     const settings=await page.evaluate(()=>{
      const plan=document.getElementById("view-plan"),strategy=document.getElementById("planStrategicPilot");
      const r=n=>n.getBoundingClientRect();
      return {areas:getComputedStyle(plan).gridTemplateAreas,width:r(plan).width,available:plan.parentElement.clientWidth-parseFloat(getComputedStyle(plan.parentElement).paddingLeft)-parseFloat(getComputedStyle(plan.parentElement).paddingRight),strategyVisible:r(strategy).height>0,controls:Array.from(strategy.querySelectorAll("button,select")).filter(n=>r(n).width>0&&r(n).height>0).map(n=>({id:n.id,height:r(n).height,inside:r(n).left>=r(strategy).left-1&&r(n).right<=r(strategy).right+1})),hidden:["planDays","planCwlSeasonEntry","mobileDaySwitcher"].every(id=>getComputedStyle(document.getElementById(id)).display==="none"),overflow:document.documentElement.scrollWidth>innerWidth+3};
     });
     assert.equal(settings.hidden,true,JSON.stringify({width,height,settings}));
     assert.equal(settings.strategyVisible,true,JSON.stringify({width,height,settings}));
     assert.equal(settings.overflow,false,JSON.stringify({width,height,settings}));
     assert.doesNotMatch(settings.areas,/"overview days season"/);
     assert.ok(settings.controls.length>=3,JSON.stringify(settings));
     for(const c of settings.controls)assert.ok(c.inside&&c.height>=43.5,JSON.stringify({width,height,c}));
     if(settings.available>=700){
      assert.match(settings.areas,/"overview strategy"/);
      assert.ok(settings.width<=1101,JSON.stringify(settings));
     }
     if(dir)await page.screenshot({path:path.join(dir,"live-plan-settings-"+width+"-"+height+".png")});
     assert.equal(await page.locator('#livePlanWorkspaceNav [data-live-plan-view="settings"]').getAttribute("aria-pressed"),"true");
     // Both features share the actual topbar and app shell: notifications
     // must not change the selected workspace or the existing roster.
     const bell=page.locator("#cwlNotificationButton");
     assert.equal(await bell.isVisible(),true);
     await bell.click();
     assert.equal(await page.locator("#cwlNotificationDialog").isVisible(),true);
     assert.equal(await page.locator("#cwlNotificationCount").textContent(),"1");
     assert.match(await page.locator("#cwlNotificationList").textContent(),/Testspieler/);
     await page.locator("#cwlNotificationClose").click();
     assert.equal(await page.locator("#cwlNotificationDialog").isVisible(),false);
     assert.equal(await page.locator('#livePlanWorkspaceNav [data-live-plan-view="settings"]').getAttribute("aria-pressed"),"true");
     // Simulate capability loss in the read-only fixture; the explanatory
     // fallback remains visible without showing editable settings.
     await page.evaluate(()=>{window.__wideContext=null;window.__widePilot.sync()});
     assert.equal(await page.locator("#planModeUnavailable").isVisible(),true);
     assert.equal(await page.locator("#planStrategicPilot").isVisible(),false);
     await page.evaluate(()=>{window.__wideContext={key:"wide-fixture",token:"rev2",phase:"daily",ready:true,role:"owner",clanTag:"#P02",slots:15,days:7,sharedMode:"balanced",automatic:true,canSetMode:true};window.__widePilot.sync()});
     await page.locator('#livePlanWorkspaceNav [data-live-plan-view="days"]').click();
     await settleLayout();
     assert.equal(await page.locator('#livePlanWorkspaceNav [data-live-plan-view="days"]').getAttribute("aria-pressed"),"true");
     const restored=await page.evaluate(()=>({areas:getComputedStyle(document.getElementById("view-plan")).gridTemplateAreas,visible:getComputedStyle(document.getElementById("planDays")).display!=="none",chips:document.querySelectorAll("#planDays .lineup>.player-chip").length}));
     assert.equal(restored.areas,result.areas);
     assert.equal(restored.visible,true);
     assert.equal(restored.chips,15);
    }
   }
  }
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});


test("shared mode and automation settings remain usable while the derived preview is unavailable",{timeout:90000},async()=>{
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://localhost").pathname;
  if(name==="/settings-test.html"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end('<main id="view-plan"><div id="anchor"></div></main>');return}
  if(!/^\/cwl-strategic-pilot-(view|controller|model)\.mjs$/.test(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":"text/javascript; charset=utf-8"});res.end(fs.readFileSync(path.join(root,name.slice(1))));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+server.address().port+"/settings-test.html");
  await page.evaluate(async()=>{
   const {createStrategicPilotView}=await import("/cwl-strategic-pilot-view.mjs");
   window.ctx={key:"A",token:"plan1",settingsToken:"settings1",ready:false,settingsReady:true,canSetMode:true,phase:"daily",role:"owner",sharedMode:"performance",automatic:true,slots:15,days:7,stale:true};
   window.calls=[];
   window.view=createStrategicPilotView({anchor:document.getElementById("anchor"),getContext:()=>window.ctx,load:()=>{throw Error("No preview must run")},
    setMode:(value,ctx,enable)=>new Promise((resolve,reject)=>window.calls.push({value,enable,key:ctx.key,resolve,reject}))});
  });
  const panel=page.locator("#planStrategicPilot"),mode=page.locator("#strategicPilotMode"),toggle=page.locator("#strategicAutoToggle"),calculate=page.locator("#strategicPilotCalculate");
  await panel.locator(":scope > summary").click();
  assert.equal(await mode.isEnabled(),true);assert.equal(await toggle.isEnabled(),true);assert.equal(await calculate.isDisabled(),true);
  await mode.selectOption("balanced");await panel.getByText("Einstellung wird gespeichert …",{exact:true}).waitFor();
  assert.equal(await toggle.isDisabled(),true);
  await page.evaluate(()=>{window.ctx={...window.ctx,token:"plan2",ready:true,stale:false};window.view.sync()});
  assert.equal(await mode.inputValue(),"balanced");assert.equal(await mode.isDisabled(),true);
  await panel.getByText("Einstellung wird gespeichert …",{exact:true}).waitFor();
  await page.evaluate(()=>{window.ctx={...window.ctx,sharedMode:"balanced",token:"plan3",settingsToken:"settings2"};window.view.sync();window.calls[0].resolve()});
  await panel.getByText("Einstellung gespeichert.",{exact:true}).waitFor();assert.equal(await mode.inputValue(),"balanced");assert.equal(await toggle.isEnabled(),true);
  await toggle.click();await panel.getByText("Einstellung wird gespeichert …",{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.calls.map(({value,enable})=>[value,enable])),[["balanced",true],["balanced",false]]);
  await page.evaluate(()=>{window.ctx={...window.ctx,automatic:false,token:"plan4",settingsToken:"settings3"};window.view.sync();window.calls[1].resolve()});
  await panel.getByText("Einstellung gespeichert.",{exact:true}).waitFor();assert.equal(await toggle.getAttribute("aria-checked"),"false");
  await toggle.click();await panel.getByText("Einstellung wird gespeichert …",{exact:true}).waitFor();
  await page.evaluate(()=>{window.calls[2].reject(Error("save failed"))});await panel.getByText("Einstellung nicht bestätigt. Bitte Cloud-Stand prüfen.",{exact:true}).waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"),"false");
  await mode.selectOption("development");await panel.getByText("Einstellung wird gespeichert …",{exact:true}).waitFor();
  await page.evaluate(()=>{window.ctx={...window.ctx,key:"B",token:"other",sharedMode:"performance",settingsToken:"other",automatic:true};window.view.sync();window.calls[3].resolve()});
  await panel.locator(":scope > summary").click();assert.equal(await mode.inputValue(),"performance");
  assert.equal(await panel.getByText("Einstellung gespeichert.",{exact:true}).isVisible(),false);assert.equal(await toggle.isEnabled(),true);
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});

test("published decision details are visible without waiting for a fresh preview and never cross clan scope",{timeout:90000},async()=>{
 const files=new Set(["cloud-app.html","cwl-planning-core.js","cwl-plan-rules.js","cwl-strategic-pilot-view.mjs","cwl-strategic-pilot-controller.mjs","cwl-strategic-pilot-model.mjs"]);
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(!files.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});res.end(fs.readFileSync(path.join(root,name)));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:")?r.continue():r.abort());
  await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.evaluate(async()=>{
   const {createStrategicPilotView}=await import("/cwl-strategic-pilot-view.mjs");
   const row=(id,after,stars)=>({id,townHall:19,rule:"auto",targetDays:null,rotationWeight:null,played:1,before:5,after,previousPublished:5,medalStars:stars,openAttacks:0,form:{source:"matchup",referenceRh:19,index:2.4,observed:2.4,n:8},reliability:{verifiedSlots:8,missed:0},dayCost:108,currentCwlAttacks:[{day:1,stars,destruction:72,attackerTh:19,defenderTh:19}]});
   const trace={version:1,mode:"performance",observedAt:Date.now()-60000,baseRevision:17,ruleChanges:{mode:null,changes:[{id:"w",field:"fixed",before:true,after:false}]},days:[
    {day:2,opponent:{known:true,n:2,average:1,pressure:.94},reference:"clash_preparation",added:["s"],removed:["g"],previous:{added:["s"],removed:["g"]},selected:["s"],players:[row("s",6,1),row("g",4,2)]},
    {day:3,opponent:{known:false,n:0,average:null,pressure:1},reference:"solver_input",added:[],removed:[],previous:{added:[],removed:[]},selected:["g"],players:[]}
   ]};
   window.__decisionContext={key:"decision-a",token:"rev17",phase:"daily",season:"2026-12",ready:true,role:"owner",clanTag:"#P02",slots:15,days:7,sharedMode:"performance",automatic:true,canSetMode:true,publishedDecision:trace,publishedRepair:{day:2,startAt:Date.now()+600000,lastChange:{observedAt:trace.observedAt,added:["s"],removed:["g"],explanation:{minimumSwaps:1,requiredRemovals:[{id:"g",reason:"out"}],requiredAdditions:[],otherNecessarySwaps:0}}},decisionPlayerNames:[{id:"w",name:"Test Weiss"},{id:"s",name:"Test Summunizer"},{id:"g",name:"Test Galaxy"}]};
   window.__decisionPilot=createStrategicPilotView({anchor:document.getElementById("planCwlSeasonEntry"),getContext:()=>window.__decisionContext,load:()=>new Promise((_r,reject)=>{window.__decisionReject=()=>reject(Error("strategic_live_unavailable"))})});
   document.body.classList.add("cloud-mode");window.__decisionPilot.sync();
  });
  const entry=page.locator("#planStrategicPilot");
  await entry.locator(":scope > summary").click();await page.locator("#strategicPilotCalculate").click();
  const section=entry.locator(".strategic-decision-details");
  await section.waitFor({state:"visible"});
  assert.match(await section.innerText(),/Rechenfaktoren der veröffentlichten Aufstellung/);
  assert.match(await section.innerText(),/Aufstellung geschützt · Tag 2/);
  assert.match(await section.innerText(),/1 notwendiger Wechsel/);
  assert.match(await section.innerText(),/RAUS-Vorgabe/);
  assert.match(await section.innerText(),/Test Weiss · Fix/);
  assert.match(await section.innerText(),/Ja → Nein/);
  assert.match(await section.innerText(),/Test Summunizer/);assert.match(await section.innerText(),/Test Galaxy/);
  assert.match(await section.innerText(),/2 vergleichbare Angriffe/);assert.match(await section.innerText(),/geringe Datenbasis/);
  assert.match(await section.innerText(),/1★ · 72 %/);
  for(const width of [320,390,1366,3440]){
   await page.setViewportSize({width,height:900});
   for(const theme of ["arena","dark","light"]){
    await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.ok(await section.evaluate(n=>n.scrollWidth<=n.clientWidth+2),"decision overflow "+width+" "+theme);
   }
  }
  await section.getByLabel("Kriegstag").selectOption("3");assert.match(await section.innerText(),/Kein bestätigter Gegner/);
  await page.evaluate(()=>window.__decisionReject());
  await page.getByText("Aktuelle CWL-Daten konnten nicht bestätigt werden. Dein Plan bleibt unverändert.",{exact:true}).waitFor();
  assert.equal(await section.isVisible(),true);assert.match(await section.innerText(),/veröffentlichten Aufstellung/);
  await page.evaluate(()=>{window.__decisionContext={...window.__decisionContext,key:"decision-b",token:"rev1",publishedDecision:null,publishedRepair:null,decisionPlayerNames:[]};window.__decisionPilot.sync()});
  assert.equal(await section.count(),0);assert.doesNotMatch(await entry.textContent(),/Test Summunizer|Test Galaxy|Test Weiss/);
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});
