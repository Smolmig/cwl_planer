"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const html=fs.readFileSync(path.join(__dirname,"../cloud-app.html"),"utf8");
const clean=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
test("active CWL workspace directly shows open attacks and switches team and plan without nested disclosures",{timeout:120000},async()=>{
 const {mountLiveAttackWorkspace}=await import("../cwl-live.mjs");
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
 for(const width of [320,390,1366,3440]){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{
   await page.setContent(clean,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:mountLiveAttackWorkspace.toString()+"\nwindow.mountAttack=mountLiveAttackWorkspace;"});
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
   assert.equal(await tabs.count(),4);
   assert.equal(await prep.locator(".lineup").isVisible(),true);
   assert.equal(await prep.locator(".cwl-copy-live-swaps").isVisible(),true);
   assert.equal(await prep.locator(".cwl-attack-workspace-counts").isVisible(),false);
   assert.equal(await prep.locator('.cwl-attack-workspace-nav [data-attack-view="plan"]').getAttribute("aria-pressed"),"true");
   assert.equal(await page.locator("#cwlCurrentDayBtn").isVisible(),true);
   assert.equal(await page.locator("#cwlPrepDayBtn").isVisible(),true);
   await tabs.filter({hasText:"In Clash"}).click();
   assert.equal(await prep.locator(".cwl-live-team-own .cwl-roster-member:visible").count(),30);
   assert.equal(await prep.locator(".cwl-prep-review").isVisible(),false);
   assert.equal(await prep.locator(".lineup").isVisible(),false);
   assert.equal(await prep.locator(".cwl-roster-list:visible").evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,"no inner roster scroll");
   await tabs.filter({hasText:"Gegner"}).click();
   assert.equal(await prep.locator(".cwl-live-team-enemy .cwl-roster-member:visible").count(),30);
   assert.equal(await prep.locator(".cwl-live-team-own").isVisible(),false);
   await tabs.filter({hasText:"Soll-Team"}).click();
   assert.equal(await prep.locator(".lineup").isVisible(),true);
   assert.equal(await prep.locator(".cwl-copy-live-swaps").isVisible(),false);
   await tabs.filter({hasText:"Wechsel"}).click();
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
