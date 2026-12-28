"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const html=fs.readFileSync(path.join(__dirname,"../cloud-app.html"),"utf8");
const clean=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
test("active CWL workspace directly shows open attacks and switches team and plan without nested disclosures",{timeout:120000},async()=>{
 const {mountLiveAttackWorkspace,liveWorkspaceModel}=await import("../cwl-live.mjs");
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
 for(const width of [320,390,1366,3440]){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{
   await page.setContent(clean,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:liveWorkspaceModel.toString()+"\n"+mountLiveAttackWorkspace.toString()+"\nwindow.mountAttack=mountLiveAttackWorkspace;"});
   await page.evaluate(()=>{
    document.body.classList.add("cloud-mode");
    const root=document.getElementById("planDays");root.innerHTML="";
    const card=document.createElement("div");card.id="day-card-0";card.className="card day-card";
    card.innerHTML='<div class="day-head"><div class="day-title">Tag 1</div></div><section class="cwl-live-day"><div class="cwl-live-header">Krieg läuft</div><div class="cwl-live-scoreboard"><b>Unser Clan</b><div class="cwl-live-score">18 : 20</div><b>Gegner</b></div><div class="cwl-live-team-grid"><details class="cwl-live-team-details cwl-live-team-own"><summary>Unser Team</summary></details><details class="cwl-live-team-details cwl-live-team-enemy"><summary>Gegnerteam</summary></details></div></section><button class="mobile-lineup-toggle">Aufklappen</button><div class="lineup"><div class="player-chip">Unser Spieler</div></div><div class="actions day-actions"><button class="btn">Planaktion</button></div>';
    for(const side of ["own","enemy"])for(let i=0;i<15;i++){
     const row=document.createElement("div");row.className="cwl-live-attack"+(i>=10?" pending":"");
     row.innerHTML='<div class="cwl-live-attack-result"><span class="cwl-live-stars">'+(i>=10?"☆☆☆":"★★★")+'</span><span>'+(i>=10?"–":"100 %")+'</span></div><div class="cwl-live-fight"><div class="cwl-live-player"><b>Langer Spielername '+(i+1)+'</b></div><div class="cwl-live-attack-pending">'+(i>=10?"Angriff offen":"")+'</div></div>';
     card.querySelector(".cwl-live-team-"+side).append(row);
    }
    root.append(card);
    window.mountAttack(card.querySelector(".cwl-live-day"),card,{fresh:true,complete:true,missing:5,attacks:10,enemyAttacks:10,slots:15});
   });
   for(const theme of ["arena","light"]){
    await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
    const card=page.locator("#day-card-0"),tabs=card.locator("[data-attack-view]");
    await tabs.filter({hasText:"Offen"}).click();
    assert.equal(await card.locator(".cwl-live-team-own .cwl-live-attack:visible").count(),5);
    assert.equal(await card.locator(".cwl-live-team-enemy").isVisible(),false);
    assert.equal(await card.locator(".lineup").isVisible(),false);
    assert.equal(await card.locator("details summary:visible").count(),0);
    assert.equal(await card.locator(".cwl-live-attack-result:visible").count(),0,"pending rows have no score placeholder");
    if(width>=1000)assert.ok((await card.boundingBox()).width<=1161,"wide day card must stay readable");
    if(width<=370)assert.equal(await tabs.first().evaluate(b=>getComputedStyle(b.parentElement).gridTemplateColumns.split(" ").length),2,"small screens use 2-column navigation");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"overflow "+width+" "+theme);
    for(const tab of await tabs.all())assert.ok((await tab.boundingBox()).height>=44);
    if(process.env.CWL_UX_SCREENSHOTS){fs.mkdirSync(process.env.CWL_UX_SCREENSHOTS,{recursive:true});await card.screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"active-war-open-"+theme+"-"+width+".png"),animations:"disabled",timeout:10000});}
    await tabs.filter({hasText:"Unser Team"}).click();assert.equal(await card.locator(".cwl-live-team-own .cwl-live-attack:visible").count(),15);
    await tabs.filter({hasText:"Gegner"}).click();assert.equal(await card.locator(".cwl-live-team-enemy .cwl-live-attack:visible").count(),15);
    assert.equal(await card.locator(".cwl-live-team-own").isVisible(),false);
    await tabs.filter({hasText:"Aufstellung"}).click();assert.equal(await card.locator(".lineup").isVisible(),true);assert.equal(await card.locator(".day-actions").isVisible(),true);
    assert.equal(await card.locator(".cwl-live-team-grid").isVisible(),false);
    assert.equal(await card.locator(".mobile-lineup-toggle").isVisible(),false);
   }
   await page.evaluate(()=>{
    const card=document.getElementById("day-card-0"),section=card.querySelector(".cwl-live-day");
    section.querySelectorAll(".cwl-attack-workspace-nav,.cwl-attack-workspace-note,.cwl-attack-workspace-empty,.cwl-attack-workspace-counts").forEach(n=>n.remove());
    section.querySelectorAll(".cwl-live-team-own .cwl-live-attack.pending").forEach(n=>n.remove());
    window.mountAttack(section,card,{fresh:false,complete:false,missing:0,attacks:10,enemyAttacks:10,slots:15});
   });
   assert.match(await page.locator(".cwl-attack-workspace-note").innerText(),/unvollständig.*Gespeicherter Stand/);
   assert.match(await page.locator(".cwl-attack-workspace-empty").innerText(),/Keine vollständigen Angaben/);
   assert.equal(await page.locator('[data-attack-view="open"]').innerText(),"Offen · ?");
   // Rebuild the same section just as an API update would. The selected view must
   // not persist from preparation into active attacks or from active into results.
   await page.evaluate(()=>{
     const card=document.getElementById("day-card-0"),section=card.querySelector(".cwl-live-day");
     const grid=section.querySelector(".cwl-live-team-grid");
     section.querySelectorAll(".cwl-attack-workspace-nav,.cwl-attack-workspace-note,.cwl-attack-workspace-empty,.cwl-attack-workspace-counts").forEach(n=>n.remove());
     const review=document.createElement("div");review.className="cwl-prep-review";review.innerHTML='<b>Wechsel nötig</b><button type="button" class="cwl-copy-live-swaps">Aufstellungswechsel kopieren</button>';grid.before(review);
     for(const side of ["own","enemy"]){
       const team=grid.querySelector(".cwl-live-team-"+side);
       team.querySelectorAll(".cwl-live-attack").forEach(n=>n.remove());
       const roster=document.createElement("ol");roster.className="cwl-roster-list";
       for(let i=0;i<30;i++){const li=document.createElement("li");li.className="cwl-roster-member";li.textContent="RH 18 Spieler "+(i+1);roster.append(li)}
       team.append(roster);
     }
     window.mountAttack(section,card,{phase:"preparation",fresh:true,complete:true,preferred:"open"});
     document.getElementById("cwlCurrentDayBtn").hidden=false;
     document.getElementById("cwlPrepDayBtn").hidden=false;
   });
   const prep=page.locator("#day-card-0"),tabs=prep.locator("[data-attack-view]");
   assert.equal(await tabs.count(),3);
   assert.equal(await prep.locator(".lineup").isVisible(),true);
   assert.equal(await prep.locator(".cwl-copy-live-swaps").isVisible(),true);
   assert.equal(await prep.locator(".cwl-attack-workspace-counts").isVisible(),false);
   assert.equal(await prep.locator('.cwl-attack-workspace-nav [data-attack-view="plan"]').getAttribute("aria-pressed"),"true");
   assert.equal(await page.locator("#cwlCurrentDayBtn").isVisible(),true);
   assert.equal(await page.locator("#cwlPrepDayBtn").isVisible(),true);
   await tabs.filter({hasText:"In Clash"}).click();
   assert.equal(await prep.locator(".cwl-live-team-own .cwl-roster-member:visible").count(),30);
   assert.equal(await prep.locator(".cwl-prep-review").isVisible(),true);
   assert.equal(await prep.locator(".lineup").isVisible(),false);
   assert.equal(await prep.locator(".cwl-roster-list:visible").evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,"no inner roster scroll");
   await tabs.filter({hasText:"Gegner"}).click();
   assert.equal(await prep.locator(".cwl-live-team-enemy .cwl-roster-member:visible").count(),30);
   assert.equal(await prep.locator(".cwl-live-team-own").isVisible(),false);
   await tabs.filter({hasText:"Aufstellung"}).click();
   assert.equal(await prep.locator(".lineup").isVisible(),true);
   assert.equal(await prep.locator(".cwl-copy-live-swaps").isVisible(),true);
   if(process.env.CWL_UX_SCREENSHOTS){await prep.screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"preparation-plan-"+width+".png"),animations:"disabled",timeout:10000});}
   await page.evaluate(()=>{
     const card=document.getElementById("day-card-0"),section=card.querySelector(".cwl-live-day");
     section.querySelectorAll(".cwl-attack-workspace-nav,.cwl-attack-workspace-note,.cwl-attack-workspace-empty,.cwl-attack-workspace-counts,.cwl-prep-review,.cwl-roster-list").forEach(n=>n.remove());
     const team=section.querySelector(".cwl-live-team-own");
     for(let i=0;i<15;i++){const row=document.createElement("div");row.className="cwl-live-attack"+(i===14?" pending":"");row.textContent=i===14?"Kein Angriff erfasst":"Angriff ausgeführt";team.append(row)}
     window.mountAttack(section,card,{phase:"warEnded",fresh:true,complete:true,missing:1,attacks:14,enemyAttacks:15,slots:15,preferred:"open"});
   });
   assert.equal(await tabs.count(),3);
   assert.equal(await prep.locator('[data-attack-view="open"]').count(),0);
   assert.equal(await prep.locator('[data-attack-view="own"]').getAttribute("aria-pressed"),"true");
   assert.equal(await prep.locator(".cwl-live-team-own .cwl-live-attack:visible").count(),15);
   assert.match(await prep.locator(".cwl-attack-workspace-note").innerText(),/Krieg beendet/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   if(process.env.CWL_UX_SCREENSHOTS){await prep.screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"completed-war-"+width+".png"),animations:"disabled",timeout:10000});}

  }finally{await page.close()}
 }
 }finally{await browser.close()}
});

test("responsive CWL uses actual content width and preserves planning controls during temporary data loss",{timeout:240000},async()=>{
 const liveSource=fs.readFileSync(path.join(__dirname,"../cwl-live.mjs"),"utf8");
 const start=liveSource.indexOf("function syncLivePlanningDisclosures("),end=liveSource.indexOf("export function createCwlLive(",start);
 assert.ok(start>=0&&end>start);
 const {createStrategicPilotView}=await import("../cwl-strategic-pilot-view.mjs");
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
 for(const width of [320,360,390,430,768,1024,1100,1280,1366,1440,1920,2560,3440]){
  const page=await browser.newPage({viewport:{width,height:width>=1000&&width<=1366?768:900}});
  try{
   await page.setContent(clean,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:liveSource.slice(start,end).replace("export function syncLivePlanWorkspace","function syncLivePlanWorkspace")+"\nwindow.syncWorkspace=syncLivePlanWorkspace;\n"+["cwl-strategic-pilot-model.mjs","cwl-strategic-pilot-controller.mjs"].map(f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"")).join("\n")+"\n"+createStrategicPilotView.toString()+"\nwindow.createPilot=createStrategicPilotView;"});
   await page.evaluate(()=>{
    document.body.classList.add("cloud-mode");
    const plan=document.getElementById("view-plan"),root=document.getElementById("planDays");
    document.getElementById("planCwlSeasonEntry").hidden=false;
    const status=document.getElementById("strategicPublishedStatus");status.hidden=false;status.textContent="Intelligente Aufstellung aktiv · Leistung";
    root.innerHTML='<section class="card day-card" data-attack-workspace="plan"><h3>Tag 1</h3><div class="lineup"></div></section>';
    for(let i=0;i<30;i++){const node=document.createElement("div");node.className="player-chip"+(i===4?" cwl-plan-actual-exit":"");const name=document.createElement("b");name.textContent=i%4===0?"Sehr langer Spielername "+(i+1):"Spieler "+(i+1);const meta=document.createElement("span");meta.className="player-meta";meta.textContent="RH19 · CWL aktuell: 100 % 3★ · 2 gespielt";node.append(name,meta);root.querySelector(".lineup").append(node)}
    const tabs=document.getElementById("mobileDayTabs");for(let i=0;i<7;i++){const b=document.createElement("button");b.className="btn small";b.textContent="Tag "+(i+1);tabs.append(b)}
    window.ctx={key:"same-clan",token:"same-revision",phase:"daily",slots:15,days:7,sharedMode:"performance",automatic:true,canSetMode:true,ready:true};
    window.calls=0;
    window.pilot=window.createPilot({anchor:document.getElementById("planCwlSeasonEntry"),getContext:()=>window.ctx,load:()=>{window.calls++},setMode:()=>{window.calls++}});
    window.syncWorkspace(plan,true,"clan|2026-12");
    document.getElementById("planReviewPanel").hidden=false;
   });
   for(const theme of (width===390||width===1366?["arena","dark","light","cyber","cyberlight"]:["arena","light"])){
    await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
    const nav=page.locator("#livePlanWorkspaceNav"),overview=page.locator("#planOverview"),day=page.locator("#planDays .day-card");
    await nav.getByRole("button",{name:"Kriegstage"}).click();
    assert.equal(await day.isVisible(),true);assert.equal(await page.locator("#view-plan #planReviewPanel").count(),0);
    assert.equal(await page.locator("#membersReviewManageHost #planReviewPanel").count(),1);
    const available=await page.locator("main.content").evaluate(n=>{const s=getComputedStyle(n);return n.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)});
    assert.equal(await day.locator(".player-chip:visible").count(),30);
    if(available>=940){
     const a=await overview.boundingBox(),b=await day.boundingBox(),n=await nav.boundingBox();
     assert.ok(b.x>=a.x+a.width+8,"war day next to overview");
     assert.ok(Math.abs(a.y-b.y)<4,"war starts beside overview rather than below");
     assert.ok(n.width<=461,"desktop tabs not stretched");
     assert.ok(b.width>a.width*1.5,"actual war content gets more width");
    }else{
     const a=await overview.boundingBox(),b=await day.boundingBox();
     assert.ok(b.y>=a.y+a.height-2,"narrower view keeps full-width day below overview");
     assert.ok(b.width>=available-12,"full-width roster on narrow windows");
    }
    assert.ok(await day.locator(".player-chip").evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+2)), "long roster labels stay within cards");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"day overflow "+width+" "+theme);
    if(process.env.CWL_UX_SCREENSHOTS){fs.mkdirSync(process.env.CWL_UX_SCREENSHOTS,{recursive:true});await page.locator("#view-plan").screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"live-desktop-days-"+theme+"-"+width+".png"),animations:"disabled",timeout:10000})}
    await nav.getByRole("button",{name:"Planungsmodus"}).click();
    const entry=page.locator("#planStrategicPilot"),toggle=page.locator("#strategicAutoToggle"),select=page.locator("#strategicPilotMode"),calculate=page.locator("#strategicPilotCalculate");
    assert.equal(await entry.isVisible(),true);assert.equal(await toggle.isVisible(),true);
    assert.equal(await day.isVisible(),false);assert.equal(await page.locator("#planReviewPanel").isVisible(),false);
    await page.evaluate(()=>{window.ctx={...window.ctx,ready:false,stale:true};window.pilot.sync();window.syncWorkspace(document.getElementById("view-plan"),true,"clan|2026-12")});
    assert.equal(await entry.isVisible(),true);assert.equal(await toggle.isDisabled(),true);assert.equal(await select.isDisabled(),true);assert.equal(await calculate.isDisabled(),true);
    assert.match(await entry.innerText(),/vorübergehend gesperrt/);
    await page.evaluate(()=>{document.getElementById("strategicAutoToggle").dispatchEvent(new MouseEvent("click",{bubbles:true}));window.ctx={...window.ctx,ready:true,stale:false};window.pilot.sync()});
    assert.equal(await page.evaluate(()=>window.calls),0);
    assert.equal(await toggle.isEnabled(),true);assert.equal(await select.inputValue(),"performance");
    if(available>=700){const a=await overview.boundingBox(),b=await entry.boundingBox();assert.ok(b.x>=a.x+a.width+8);assert.ok((await toggle.boundingBox()).width<=521)}
    else{const a=await overview.boundingBox(),b=await entry.boundingBox();assert.ok(b.y>=a.y+a.height-2,"single column on phones");assert.ok((await toggle.boundingBox()).height>=44)}
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"settings overflow "+width+" "+theme);
    if(process.env.CWL_UX_SCREENSHOTS)await page.locator("#view-plan").screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"live-desktop-settings-"+theme+"-"+width+".png"),animations:"disabled",timeout:10000});
   }
   if(width===1100||width===1280){
    await page.evaluate(()=>document.body.classList.add("sidebar-collapsed"));
    await page.locator("#livePlanWorkspaceNav").getByRole("button",{name:"Kriegstage"}).click();
    const a=await page.locator("#planOverview").boundingBox(),b=await page.locator("#planDays").boundingBox();
    const available=await page.locator("main.content").evaluate(n=>{const s=getComputedStyle(n);return n.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)});
    if(available>=940)assert.ok(b.x>=a.x+a.width+8,"collapsed sidebar expands main workspace");
    else assert.ok(b.y>=a.y+a.height-2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await page.locator("#livePlanWorkspaceNav").getByRole("button",{name:"Planungsmodus"}).click();
   }
   await page.evaluate(()=>{window.ctx=null;window.pilot.sync()});
   assert.equal(await page.locator("#planModeUnavailable").isVisible(),true);
  }finally{await page.close()}
 }
 }finally{await browser.close()}
});
