"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const html=fs.readFileSync(path.join(__dirname,"../cloud-app.html"),"utf8");
const clean=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
const fn=html.slice(html.indexOf("function renderMobileDays(){"),html.indexOf("function markRosterAbsenceEdit("));
test("CWL day navigation and expanded lineup remain usable on mobile and ultrawide",{timeout:120000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
 for(const width of [320,390,1366,3440]){
  const page=await browser.newPage({viewport:{width,height:900}});
  try{
   await page.setContent(clean,{waitUntil:"domcontentloaded"});
   await page.evaluate(()=>{
    document.body.classList.add("cloud-mode");
    const root=document.getElementById("planDays");
    for(let i=0;i<7;i++){
     const card=document.createElement("div");card.className="card day-card mobile-lineup-expanded";
     card.innerHTML='<div class="day-head"><div><div class="day-title">Tag '+(i+1)+'</div><div class="statusline">30/30 Spieler · Aufstellung in Clash fix</div></div><span class="badge ok">IN CLASH FIX</span><button class="btn small why-day-btn">ⓘ</button></div><button class="btn small mobile-lineup-toggle">Aufstellung einklappen</button><div class="warntext">⚠ Testhinweis: Aufstellung prüfen</div><div class="lineup"></div><div class="actions day-actions"><span class="statusline">Aufstellung durch Clash bestätigt · Krieg läuft.</span><button class="btn small">Plan-Rotation kopieren</button></div>';
     for(let j=0;j<30;j++){const p=document.createElement("div");p.className="player-chip";p.textContent="LangerSpielername "+(j+1);card.querySelector(".lineup").append(p)}
     root.append(card);
    }
   });
   await page.addScriptTag({content:'let state={config:{days:7},locks:[{locked:true},...Array.from({length:6},()=>({locked:false}))]},lastPlan={dayPlans:[{locked:true},{locked:true},...Array.from({length:5},()=>({locked:false}))]},mobileSelectedDay=null,uiSettings={dayViewMode:"single"};function playedPrefixLength(){return 1}function saveUiSettings(){}\n'+fn+'\nrenderMobileDays();'});
   for(const theme of ["arena","light"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    const buttons=page.locator("#mobileDayTabs button");
    assert.equal(await buttons.count(),7);assert.equal(await buttons.nth(1).getAttribute("aria-label"),"Tag 2, Aufstellung fix");
    await buttons.nth(3).focus();await buttons.nth(3).press("Enter");
    assert.equal(await buttons.nth(3).getAttribute("aria-pressed"),"true");
    assert.equal(await buttons.nth(3).evaluate(b=>document.activeElement===b),true,"keyboard focus lost after rerender");
    await page.evaluate(()=>renderMobileDays());
    assert.equal(await buttons.nth(3).evaluate(b=>document.activeElement===b),true,"background redraw lost focus");
    assert.equal(await page.locator("#planDays .day-card:not(.mobile-day-hidden)").count(),1);
    const info=await page.evaluate(()=>{
     const card=document.querySelector("#planDays .day-card:not(.mobile-day-hidden)"),lineup=card.querySelector(".lineup");
     const warning=getComputedStyle(card.querySelector(".warntext"));
     return {warningBorder:warning.borderLeftWidth,warningColor:warning.color,scroll:document.documentElement.scrollWidth,buttonHeight:document.querySelector("#mobileDayTabs button").getBoundingClientRect().height,cols:getComputedStyle(lineup).gridTemplateColumns.split(/\s+/).length,overflow:[...lineup.children].some(n=>n.scrollWidth>n.clientWidth+2)};
    });
    assert.ok(info.scroll<=width+2,JSON.stringify(info));assert.ok(info.buttonHeight>=44);assert.equal(info.overflow,false);assert.equal(info.warningBorder,"3px");
    if(width<700)assert.equal(info.cols,2);
    if(process.env.CWL_UX_SCREENSHOTS){fs.mkdirSync(process.env.CWL_UX_SCREENSHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"cwl-day-"+theme+"-"+width+".png"),animations:"disabled",timeout:10000});}
   }
  }finally{await page.close()}
 }
 }finally{await browser.close()}
});
