"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium,webkit}=require("playwright"),engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const root=path.resolve(__dirname,".."),id="f4260000-0000-4000-8000-000000000007";
const metrics=[["donations",3600],["cwAttacks",8],["raidCompletedWeekends",3],["rankedAttacks",60],["homeAttacks",100],["clanGamesPoints",4000]];
const ref=i=>(i+1).toString(16).padStart(24,"0");
const fixture=()=>({schemaVersion:1,title:"United Fighters · Grind Test",start:"2026-12-10",end:"2027-01-06",refreshedAt:new Date().toISOString(),rules:metrics.map(([metric,minimum])=>({metric,minimum})),qualificationPolicy:{requiredCategories:[],minimumOptionalCategories:4,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[{metric:"donations",minimum:5000}]}},totalTickets:100,participants:Array.from({length:50},(_,i)=>({id:ref(i),name:i===0?"Alpha mit einem sehr langen Spielernamen":i===1?"Beta <script>":"Spieler "+i,status:i<20?"qualified":"unknown",tickets:i<20?5:0,checks:metrics.map(([metric,minimum],j)=>({metric,minimum,value:i===49?null:i<20&&j<5?minimum:Math.floor(minimum/2),status:i<20&&j<5?"met":"unknown",coverage:"lower_bound"})),qualification:{optionalMet:i<20?5:0,minimumOptionalCategories:4,baseTickets:i<20?4:0,bonusTickets:i<20?1:0,bonusPending:false},sources:{battle:{lastObservedAt:"2026-12-10T12:00:00Z",quality:"partial"},games:{lastObservedAt:null}}}))});
test("Obsidian public browser: anonymous data, complete goal cards, fixed navigation, ring clearance and revocation",{timeout:90000},async()=>{
 const b=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await b.newPage({viewport:{width:390,height:844},serviceWorkers:"block"}),errors=[],requests=[];let data=fixture(),networkError=false;
  data.live={players:{[ref(0)]:{cwAttacks:1,raidCompletedWeekends:{inside:true,attacks:5,limit:5}}}};
  data.participants[0].checks[1].value=7;data.participants[0].checks[1].status="unknown";
  data.participants[0].checks[2].value=null;data.participants[0].checks[2].status="unknown";
  page.on("pageerror",e=>errors.push(e.message));
  const assets={"grind.html":"text/html","grind-obsidian.css":"text/css","grind-public-app.mjs":"text/javascript","grind-public-view.mjs":"text/javascript","grind-obsidian-model.mjs":"text/javascript","grind-obsidian-view.mjs":"text/javascript","grind-obsidian-components.mjs":"text/javascript","cwl-raffle-reveal.mjs":"text/javascript"};
  await page.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.hostname==="grind.test"){
    const file=u.pathname.slice(1);return assets[file]?route.fulfill({contentType:assets[file],body:fs.readFileSync(path.join(root,file),"utf8")}):route.abort();
   }
   if(u.pathname==="/rest/v1/rpc/cwl_grind_report_submit"){const headers={"access-control-allow-origin":"*","access-control-allow-headers":"apikey,content-type","access-control-allow-methods":"POST, OPTIONS"};if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});const body=req.postDataJSON();assert.equal(body.p_public,id);assert.equal(body.p_player,ref(0));assert.equal(body.p_area,"general");assert.equal(body.p_description,"Testmeldung für Fortschritt");assert.match(body.p_request,/^[0-9a-f-]{36}$/);return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({status:"accepted",receipt:"f4500000-0000-4000-8000-000000000099"})});}
   if(u.pathname==="/rest/v1/rpc/cwl_grind_public_read"){
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"apikey,content-type","access-control-allow-methods":"POST, OPTIONS"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    assert.equal(req.method(),"POST");assert.deepEqual(req.postDataJSON(),{p_public:id});assert.ok(req.headers().apikey.startsWith("sb_publishable_"));assert.equal(req.headers().authorization,undefined);
    requests.push(req.url());return route.fulfill({status:networkError?503:200,headers,contentType:"application/json",body:JSON.stringify(networkError?{error:"fixture"}:data)});
   }
   return route.abort();
  });
  const url="https://grind.test/grind.html#event="+id;
  await page.goto(url.replace("#event=","?from=planner#event="));await page.locator(".team-grid .member").first().waitFor();
  const back=page.locator(".mobile-nav .planner-return");assert.equal(await back.isVisible(),true);assert.equal(await back.getAttribute("href"),"./cloud-app.html");assert.equal(page.url(),url);
  await page.reload();await back.waitFor({state:"visible"});assert.equal(page.url(),url);
  await page.setViewportSize({width:320,height:700});await page.waitForFunction(()=>innerWidth===320);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.setViewportSize({width:390,height:844});
  await page.goto("about:blank");await page.goto(url.replace("#event=","?event="));await page.locator(".team-grid .member").first().waitFor();assert.equal(await page.locator(".planner-return").count(),0);
  assert.equal(await page.locator(".team-grid .member").count(),50);
  await page.getByRole("button",{name:"Spieler auswählen",exact:true}).click();
  await page.locator("dialog[open]").waitFor();
  await page.locator(".dialog-list button").first().click();await page.locator(".hero").waitFor();
  assert.match(await page.locator(".hero").innerText(),/Alpha/);
  assert.equal(await page.locator(".left .goals .goal").count(),6);assert.equal(await page.locator(".left .goal-kind").count(),6);
  const raid=page.locator(".left .goal").filter({hasText:"Raid-Wochenenden"});
  assert.match(await raid.locator(".goal-value").innerText(),/1\s*\/ 3/);
  assert.match(await raid.locator(".live-progress").innerText(),/5 \/ 5/);
  const cw=page.locator(".left .goal").filter({hasText:"CW-Angriffe"});
  assert.match(await cw.locator(".check").getAttribute("aria-label"),/Live.*Erfüllt/);
  assert.equal(await cw.locator(".progress i").evaluate(i=>i.style.width),"100%");
  const bonusGoal=page.locator(".left .goals .goal.bonus-stage");assert.equal(await bonusGoal.count(),1);assert.match(await bonusGoal.locator(".check").getAttribute("aria-label"),/Bonusziel/);assert.match(await bonusGoal.locator(".goal-value").innerText(),/5[.\s]000/);assert.match(await page.locator(".ticket-val").innerText(),/^5\s*Lose$/);
  assert.equal(await page.locator(".team-grid .member .mini").count(),300);
  const dir=process.env.CWL_UX_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const [width,height] of [[320,700],[360,800],[390,844],[430,932],[768,1024],[1024,768],[1366,768],[1920,1080],[2560,1440],[3440,1440]]){
   await page.setViewportSize({width,height});
   await page.waitForFunction(w=>innerWidth===w&&matchMedia("(max-width:680px)").matches===(w<=680),width);
   const geo=await page.evaluate(()=>{
    const r=document.querySelector(".ring").getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2;
    const far=Math.max(...Array.from(document.querySelectorAll(".ring-center strong,.ring-center small")).flatMap(el=>{const b=el.getBoundingClientRect();return [[b.left,b.top],[b.right,b.top],[b.left,b.bottom],[b.right,b.bottom]].map(([x,y])=>Math.hypot(x-cx,y-cy))}));
    const nav=document.querySelector(".mobile-nav"),navRect=nav.getBoundingClientRect();
    return {overflow:document.documentElement.scrollWidth>innerWidth+2,cols:getComputedStyle(document.querySelector(".team-grid")).gridTemplateColumns.split(" ").length,far,inner:r.width*.40,nav:getComputedStyle(nav).display,position:getComputedStyle(nav).position,bottom:navRect.bottom};
   });
   assert.equal(geo.overflow,false,JSON.stringify({width,geo}));assert.ok(geo.far<geo.inner+1,JSON.stringify({width,geo}));
   if(width<=680){assert.equal(geo.position,"fixed");assert.ok(Math.abs(geo.bottom-height)<3);assert.equal(geo.cols,1)}else assert.equal(geo.nav,"none");
   if(width>=1366)assert.ok(geo.cols>=2,JSON.stringify({width,geo}));
   if(dir)await page.screenshot({path:path.join(dir,"grind-obsidian-"+width+".png")});
  }
  await page.setViewportSize({width:1920,height:1080});
  await page.waitForFunction(()=>!document.querySelector(".team-pager").hidden);
  const pager=page.locator(".team-pager"),visibleCards=page.locator(".team-grid .member");
  const count=await visibleCards.count();assert.ok(count>=2&&count<50);
  assert.match(await pager.innerText(),/Seite 1 von/);
  const first=await visibleCards.first().getAttribute("aria-label");
  await pager.getByRole("button",{name:"Weiter"}).click();
  assert.match(await pager.innerText(),/Seite 2 von/);assert.notEqual(await visibleCards.first().getAttribute("aria-label"),first);
  const pageTwoFirst=await visibleCards.first().getAttribute("aria-label");
  data.live.players[ref(0)].raidCompletedWeekends.limit=6;
  data={...data,title:"United Fighters · Grind Live",refreshedAt:new Date().toISOString()};
  await page.locator(".source-button").click();await page.locator("dialog").getByRole("button",{name:"Datenstand neu laden",exact:true}).click();
  await page.getByRole("heading",{name:"United Fighters · Grind Live"}).waitFor();
  await page.waitForFunction(()=>document.getElementById("grind-root").getAttribute("aria-busy")==="false");
  assert.match(await raid.locator(".goal-value").innerText(),/0\s*\/ 3/);
  assert.match(await raid.locator(".live-progress").innerText(),/5 \/ 6/);
  assert.match(await pager.innerText(),/Seite 2 von/);assert.equal(await visibleCards.first().getAttribute("aria-label"),pageTwoFirst);
  assert.ok(await pager.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+2),"Desktop pager should fit first viewport");
  await pager.getByRole("button",{name:"Zurück"}).click();assert.match(await pager.innerText(),/Seite 1 von/);
  assert.equal(await pager.getByRole("button",{name:"Zurück"}).isDisabled(),true);
  await page.locator(".team input[type=search]").fill("Spieler 49");
  assert.equal(await visibleCards.count(),1);assert.match(await visibleCards.first().innerText(),/Spieler 49/);assert.equal(await pager.isVisible(),false);
  await page.locator(".team input[type=search]").fill("");assert.match(await pager.innerText(),/Seite 1 von/);
  await page.locator(".head .nav").getByRole("button",{name:"Spieler",exact:true}).click();assert.equal(await visibleCards.count(),50);
  await page.locator(".head .nav").getByRole("button",{name:"Übersicht",exact:true}).click();
  await page.setViewportSize({width:1366,height:768});
  await page.waitForFunction(()=>!document.querySelector(".team-pager").hidden);
  await page.locator(".team-grid .member").nth(1).hover();
  assert.ok(await page.locator(".team-grid .member").nth(1).evaluate(e=>e.style.getPropertyValue("--mx")!==""));
  await page.locator(".team-grid .member").nth(1).click();await page.locator("dialog[open]").waitFor();
  assert.match(await page.locator("dialog").innerText(),/Beta <script>/);assert.equal(await page.locator("dialog script").count(),0);
  assert.equal(await page.locator("dialog .inspect-goals .goal").count(),6);
  await page.locator("dialog").getByRole("button",{name:"Schließen",exact:true}).click();
  assert.match(await page.locator(".hero").innerText(),/Alpha/);
  await page.locator(".team input[type=search]").fill("beta");assert.equal(await page.locator(".team-grid .member").count(),1);
  await page.locator(".source-button").click();await page.locator("dialog[open]").waitFor();
  assert.match(await page.locator("dialog").innerText(),/teilweise/);assert.match(await page.locator("dialog").innerText(),/Nächster Seitenabruf/);await page.locator("dialog").getByRole("button",{name:"Problem melden",exact:true}).click();assert.equal(await page.locator("dialog").getByLabel("Spieler",{exact:true}).inputValue(),ref(0));assert.match(await page.locator("dialog").innerText(),/privat an die Clanverwaltung/);for(const width of [320,390,430]){await page.setViewportSize({width,height:844});const spacing=await page.locator(".report-actions").evaluate(n=>{const [a,b]=n.querySelectorAll("button");return {gap:b.getBoundingClientRect().top-a.getBoundingClientRect().bottom,overflow:n.scrollWidth>n.clientWidth+1}});assert.ok(spacing.gap>=11.5,JSON.stringify({width,spacing}));assert.equal(spacing.overflow,false)}await page.setViewportSize({width:1366,height:768});await page.getByRole("button",{name:"Meldung absenden",exact:true}).click();assert.match(await page.locator("dialog [role=status]").innerText(),/beschreibe das Problem/);await page.locator("dialog").getByLabel("Problembeschreibung").fill("Testmeldung für Fortschritt");await page.getByRole("button",{name:"Meldung absenden",exact:true}).click();await page.waitForFunction(()=>document.querySelector("dialog [role=status]")?.textContent.includes("privat übermittelt"));await page.locator("dialog").getByRole("button",{name:"Schließen",exact:true}).click();await page.locator(".source-button").click();
  await page.locator("dialog").getByRole("button",{name:"Datenstand neu laden",exact:true}).click();await page.waitForFunction(()=>document.getElementById("grind-root").getAttribute("aria-busy")==="false");
  assert.equal(await page.locator(".team input[type=search]").inputValue(),"beta");
  await page.reload();await page.locator(".hero").waitFor();assert.match(await page.locator(".hero").innerText(),/Alpha/);
  await page.locator(".head .nav").getByRole("button",{name:"Event",exact:true}).click();assert.match(await page.locator(".rule-grid").innerText(),/Vier|4 von 6/);assert.match(await page.locator(".rule-grid").innerText(),/Der gezogene Spieler muss Mitglied unseres Clan-Discords sein/);assert.doesNotMatch(await page.locator(".rule-grid").innerText(),/Einzelprüfung/);
  assert.match(await page.locator(".rule-grid").innerText(),/Weitere Wahlkategorien können Bonuslose bringen/);
  const oldPolicy=data.qualificationPolicy;data={...data,qualificationPolicy:{...oldPolicy,minimumOptionalCategories:6}};await page.reload();await page.locator(".hero").waitFor();
  await page.locator(".head .nav").getByRole("button",{name:"Event",exact:true}).click();
  assert.doesNotMatch(await page.locator(".rule-grid").innerText(),/Weitere Wahlkategorien können Bonuslose bringen/);
  data={...data,qualificationPolicy:oldPolicy};await page.reload();await page.locator(".hero").waitFor();await page.locator(".head .nav").getByRole("button",{name:"Event",exact:true}).click();
  await page.locator(".head .nav").getByRole("button",{name:"Übersicht",exact:true}).click();await page.locator(".hero").waitFor();
  // A prolonged absence only adds a hint. Every event participant and ticket stays.
  data.participants=data.participants.map((p,i)=>({...p,awayLong:i===1?true:i===49?null:false}));
  await page.setViewportSize({width:390,height:844});await page.reload();await page.locator(".team-grid .member").first().waitFor();
  assert.equal(await page.locator(".team-grid .member").count(),50);
  assert.match(await page.locator(".team-grid .member").nth(1).innerText(),/Seit mindestens 3 Tagen nicht im Clan/);
  assert.match(await page.locator(".team-grid .member").nth(1).locator(".member-ticket").innerText(),/5/);
  assert.equal(await page.locator(".team-grid .member-away").count(),1);
  data.participants[1].awayLong=false;
  await page.reload();await page.locator(".team-grid .member").first().waitFor();
  assert.equal(await page.locator(".team-grid .member-away").count(),0);
  assert.equal(await page.locator(".team-grid .member").count(),50);
  // Target revisions remain compact, text-only and visible at 320px.
  assert.equal(await page.locator(".rule-history").count(),0);
  data.rules=data.rules.map(r=>r.metric==="homeAttacks"?{...r,minimum:75}:r);
  data.participants=data.participants.map(p=>({...p,checks:p.checks.map(r=>r.metric==="homeAttacks"?{...r,minimum:75}:r)}));
  data.ruleChanges=[{revision:4,at:new Date().toISOString(),reason:"Aktivität fair anpassen <script>Test</script>",changes:[{metric:"homeAttacks",kind:"goal",before:100,after:75}]}];
  await page.setViewportSize({width:320,height:700});await page.reload();await page.locator(".rule-history-latest").waitFor();
  assert.equal(await page.locator(".rule-history-latest").evaluate(el=>el.open),false);
  assert.match(await page.locator(".rule-history-latest summary").innerText(),/100 → 75/);
  assert.ok(await page.locator(".rule-history-latest").evaluate(el=>el.nextElementSibling.classList.contains("main-layout")));
  await page.locator(".rule-history-latest summary").click();
  assert.match(await page.locator(".rule-history-latest").innerText(),/Aktivität fair anpassen <script>/);
  assert.equal(await page.locator(".rule-history-latest script").count(),0);
  await page.getByRole("button",{name:"Alle Regeländerungen",exact:true}).click();
  await page.locator(".rule-grid .rule-history").waitFor();
  assert.ok(await page.locator(".rule-grid .rule-history").evaluate(el=>el.open&&el.previousElementSibling.classList.contains("event-goals")));
  assert.match(await page.locator(".event-goals").innerText(),/100 → 75/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  if(dir)await page.screenshot({path:path.join(dir,"grind-rule-history-320.png"),fullPage:true});
  await page.locator(".mobile-nav").getByRole("button",{name:"Übersicht",exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  // A real public receipt fixture: existing ticket order, stored winner only.
  assert.equal(await page.getByRole("button",{name:"Ziehung ansehen"}).count(),0);
  data.official={winnerId:ref(1),ticket:7,drawnAt:new Date().toISOString(),pool:data.participants.filter(p=>p.tickets>0).map(p=>({id:p.id,name:p.name,tickets:p.tickets}))};
  data.prizeStatus="pending";await page.reload();await page.getByRole("button",{name:"Ziehung ansehen"}).waitFor();assert.match(await page.locator(".official-result").innerText(),/Gewinnübergabe noch offen/);
  await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>innerWidth===390);
  const before=requests.length;
  await page.getByRole("button",{name:"Ziehung ansehen"}).click();
  await page.locator("dialog[open] .draw-stage").waitFor();
  assert.match(await page.locator(".draw-tile.is-selected").innerText(),/LOS 008[\s\S]*Beta <script>/);
  assert.equal(await page.locator(".draw-reveal script").count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await page.getByRole("button",{name:"Ergebnis anzeigen",exact:true}).click();
  assert.match(await page.locator("[data-raffle-winner]").innerText(),/Beta <script>/);
  assert.match(await page.locator("[data-raffle-winner]").innerText(),/Gewinnlos 8 von 100/);assert.match(await page.locator("[data-raffle-winner]").innerText(),/Gewinnübergabe noch offen/);
  assert.doesNotMatch(await page.locator("[data-raffle-winner]").innerText(),new RegExp(ref(1)));
  await page.locator("dialog").getByRole("button",{name:"Schließen",exact:true}).click();
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.getByRole("button",{name:"Ziehung ansehen"}).click();
  assert.equal(await page.locator("[data-raffle-winner]").isVisible(),true);
  assert.match(await page.locator("[data-raffle-winner]").innerText(),/Beta <script>/);
  await page.locator("dialog").getByRole("button",{name:"Schließen",exact:true}).click();
  assert.equal(requests.length,before);
  data.replacementDraws=[{winnerId:ref(0),ticket:0,drawnAt:new Date().toISOString(),pool:data.official.pool.filter(p=>p.id!==ref(1))}];
  await page.reload();await page.getByRole("button",{name:"Ziehung ansehen"}).waitFor();
  assert.match(await page.locator(".official-result h2").innerText(),/Alpha/);
  assert.match(await page.locator(".official-result").innerText(),/Gewinnlos 1 von 95/);
  await page.getByText("Bisherige Ziehungen",{exact:true}).click();
  assert.match(await page.locator(".official-result details").innerText(),/Beta <script> · Gewinn verfallen/);
  await page.getByRole("button",{name:"Wiedergabe 1",exact:true}).click();
  assert.match(await page.locator("[data-raffle-winner]").innerText(),/Beta <script>/);assert.match(await page.locator("[data-raffle-winner]").innerText(),/Gewinn verfallen/);assert.doesNotMatch(await page.locator("[data-raffle-winner]").innerText(),/Herzlichen Glückwunsch|Gewinnübergabe noch offen/);
  await page.locator("dialog").getByRole("button",{name:"Schließen",exact:true}).click();
  let last=data.replacementDraws.at(-1);
  while(last.pool.length>1){const pool=last.pool.filter(e=>e.id!==last.winnerId);last={winnerId:pool[0].id,ticket:0,drawnAt:new Date().toISOString(),pool};data.replacementDraws.push(last)}
  data.prizeStatus="unawarded";await page.reload();await page.getByRole("button",{name:"Ziehung ansehen"}).waitFor();
  assert.match(await page.locator(".official-result h2").innerText(),/Ohne Gewinnvergabe abgeschlossen/);
  await page.getByRole("button",{name:"Ziehung ansehen",exact:true}).click();
  assert.match(await page.locator("[data-raffle-winner]").innerText(),/Gewinn verfallen/);
  await page.locator("dialog").getByRole("button",{name:"Schließen",exact:true}).click();
  data.prizeStatus="confirmed";await page.reload();await page.getByText("Gewinnfreigabe bestätigt",{exact:true}).waitFor();
  await page.setViewportSize({width:1366,height:768});
  data=fixture();await page.reload();await page.locator(".hero").waitFor();
  networkError=true;await page.locator(".source-button").click();await page.locator("dialog").getByRole("button",{name:"Datenstand neu laden",exact:true}).click();await page.getByText("Fortschrittsstand möglicherweise veraltet.",{exact:false}).waitFor();assert.match(await page.locator(".hero").innerText(),/Alpha/);
  networkError=false;data=null;await page.locator(".live-alert").getByRole("button",{name:"Erneut versuchen"}).click();await page.getByText("Dieser Eventlink ist nicht verfügbar oder wurde deaktiviert.").waitFor();assert.equal(await page.locator(".member").count(),0);assert.equal(await page.locator("dialog[open]").count(),0);
  assert.ok(requests.length>=4);assert.deepEqual(errors,[]);
 }finally{await b.close()}
});
test("Approved V4.1 stylesheet is used verbatim before documented live extensions",()=>{
 const reference=fs.readFileSync(path.join(root,"docs/design/grind-obsidian-v4.1-reference.html"),"utf8");
 const css=reference.match(/<style>([\s\S]*?)<\/style>/)[1];
 assert.equal(css.length,24057);
 assert.ok(fs.readFileSync(path.join(root,"grind-obsidian.css"),"utf8").startsWith(css));
});

// Exercise the planner's raid editor and shared statistics shell, duels and archive in both
// browser engines in the existing responsive UAT job.
if(process.env.CWL_TEST_BROWSER)require("./stats-workspace-browser.test.cjs");
