"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test("Grind UI creates a dated campaign, updates member marks, confirms one server winner and restores it",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;
 global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),tag="#2PYL";
  const context={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  let saved=null,discord=null,now="2026-11-25",confirm=false;
  const calls=[];
  const response=()=>({...saved,today:now,rows:[{tag,name:"Spieler A",discord,status:"qualified",checks:saved.rules.map(r=>({metric:r.metric,minimum:r.minimum,value:r.minimum,status:"met"}))}],
   qualified:1,unknown:0,pool:[{tag,name:"Spieler A"}],ready:now>saved.end,witness:"fixture-"+saved.revision});
  const api=async req=>{
   calls.push(req);
   if(req.action==="list")return saved?[saved]:[];
   if(req.action==="create"){saved={id:req.id,title:req.title,start:req.start,end:req.end,rules:req.rules,decisions:req.decisions,revision:1}}
   if(req.action==="save"){assert.equal(req.revision,saved.revision);saved={...saved,decisions:req.decisions,revision:saved.revision+1}}
   if(req.action==="discord"){discord=req.discord;return {ok:true}}
   if(req.action==="draw"){assert.equal(req.witness,"fixture-"+saved.revision);saved={...saved,revision:saved.revision+1,official:{winner:{name:"Spieler A",tag},pool:[{name:"Spieler A",tag}],ticket:0,rows:[],witness:"fixture"}}}
   return response();
  };
  const button=text=>[...root.querySelectorAll("button")].find(b=>b.textContent===text);
  const control=label=>[...root.querySelectorAll("label")].find(e=>e.querySelector("span")?.textContent===label)?.querySelector("input,select");
  const change=(e,value)=>{e.value=value;e.dispatchEvent(new dom.window.Event("change"))};
  const view=createActivityCampaignView({root,getContext:()=>context,api,confirmDraw:async()=>confirm,today:()=>now});
  assert.equal(view.open(),true);await tick();
  button("Neue Verlosung").click();
  for(const name of ["CWL-Sterne","CWL-Angriffe","CWL-Dreier"])assert.equal(control(name),undefined);
  assert.ok(control("Normale CW-Sterne"));
  assert.ok(control("Start"));button("Ausgewogener Grind").click();assert.match(root.textContent,/maximal .* Sterne/);
  change(control("Start"),"2026-12-01");change(control("Ende (einschließlich)"),"2026-12-31");
  button("Aktiver Clan").click();
  button("Verlosung anlegen").click();await tick();
  assert.equal(saved.start,"2026-12-01");assert.equal(saved.end,"2026-12-31");
  assert.equal(saved.rules.find(r=>r.metric==="cwStars").minimum,21);
  assert.equal(button("Gewinner offiziell ziehen").disabled,true);
  const oldCrypto=global.crypto;if(!oldCrypto)global.crypto=require("node:crypto").webcrypto;
  const beforeTest=calls.length;button("Testziehung starten").click();
  assert.match(root.textContent,/TESTZIEHUNG – UNVERBINDLICH/);
  assert.equal(calls.length,beforeTest);assert.equal(saved.revision,1);
  assert.equal(control("Discord (dauerhaft)"),undefined);assert.equal(control("Abgestimmt (diese Verlosung)"),undefined);
  button("Teilnehmer & Ziehung").click();assert.equal(root.querySelector("[data-grind-panel=players]").hidden,false);assert.equal(root.querySelector("[data-grind-panel=goals]").hidden,true);
  const actions=root.querySelector("[data-grind-panel=players] .grind-participation-actions");
  assert.ok(actions);assert.equal(actions.closest("details"),null);assert.equal(actions.querySelectorAll("input[type=checkbox]").length,2);
  assert.equal(control("Ausschließen").closest(".grind-participation-actions"),actions);
  control("Veranstalter").click();button("Änderungen speichern").click();await tick();
  assert.equal(saved.decisions[tag].organizer,true);
  now="2027-01-01";button("Fortschritt neu laden").click();await tick();
  assert.equal(button("Gewinner offiziell ziehen").disabled,false);
  button("Gewinner offiziell ziehen").click();await tick();assert.equal(calls.filter(x=>x.action==="draw").length,0);
  confirm=true;button("Gewinner offiziell ziehen").click();await tick();
  assert.equal(calls.filter(x=>x.action==="draw").length,1);
  assert.match(root.textContent,/OFFIZIELLES ERGEBNIS/);
  assert.equal(button("Gewinner offiziell ziehen"),undefined);
  assert.match(root.querySelector("[data-raffle-winner]").textContent,/Spieler A/);
  assert.equal(view.accessChanged({...context,session:2}),false);assert.equal(root.textContent,"");
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});

test("Grind sandbox works without a saved campaign and never calls a write or tracking API",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;
 global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),calls=[];
  const c={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const view=createActivityCampaignView({root,getContext:()=>c,api:async req=>{calls.push(req.action);return []},today:()=>"2026-11-26"});
  const button=text=>[...root.querySelectorAll("button")].find(b=>b.textContent===text);
  view.open();await tick();assert.deepEqual(calls,["list"]);assert.equal(root.querySelector("select"),null);
  button("Testen").click();assert.match(root.textContent,/nur Beispieldaten/);assert.equal(button("Verlosung anlegen"),undefined);assert.equal(button("Gewinner offiziell ziehen"),undefined);
  button("Ausgewogener Grind").click();assert.match(root.textContent,/Beispiel-Fortschritt/);assert.equal(button("Testziehung starten").disabled,false);
  button("Testziehung starten").click();assert.match(root.textContent,/TESTZIEHUNG – UNVERBINDLICH/);
  view.open();await tick();assert.deepEqual(calls,["list"]);
  button("Test beenden").click();await tick();assert.deepEqual(calls,["list","list"]);assert.doesNotMatch(root.textContent,/Beispiel-Fortschritt/);
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});

test("Grind preset estimates update live without silently rewriting draft rules",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),calls=[];
  const c={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const view=createActivityCampaignView({root,getContext:()=>c,api:async req=>{calls.push(req.action);return []},today:()=>"2026-12-01"});
  const btn=text=>[...root.querySelectorAll("button")].find(b=>b.textContent===text);
  const control=label=>[...root.querySelectorAll("label")].find(e=>e.querySelector("span")?.textContent===label)?.querySelector("input,select");
  const set=(e,value,event="change")=>{e.value=value;e.dispatchEvent(new dom.window.Event(event))};
  view.open();await tick();btn("Testen").click();
  set(control("Ende (einschließlich)"),"2026-12-31");btn("Aktiver Clan").click();
  const goal=()=>root.querySelector('[aria-label="Mindestziel Normale CW-Sterne"]');
  const info=()=>root.querySelector(".goldpass-estimate").textContent;
  assert.equal(goal().value,"21");
  assert.equal(btn("Aktiver Clan").getAttribute("aria-pressed"),"true");
  assert.match(info(),/6 normale CWs · maximal 36 Sterne/);
  assert.match(info(),/Voraussichtlich im Zeitraum beendet: 4 Raid-Wochenenden · 3 Ranked-Turniere/);
  assert.match(root.textContent,/21 CW-Sterne/);
  const assumed=()=>control("Erwartete normale CWs (optional)");
  set(assumed(),"1","input");
  assert.equal(goal().value,"21");assert.equal(btn("Aktiver Clan").getAttribute("aria-pressed"),"false");
  assert.match(info(),/21 verlangt, maximal 6/);
  set(assumed(),"0","input");assert.match(info(),/kein CW-Sternziel/);
  assert.equal(goal().value,"21");
  btn("Ausgewogener Grind").click();assert.equal(goal(),null);
  assert.equal(btn("Ausgewogener Grind").getAttribute("aria-pressed"),"true");
  set(assumed(),"1.5","input");assert.equal(btn("Aktiver Clan").disabled,true);
  set(assumed(),"","input");assert.equal(btn("Aktiver Clan").disabled,false);
  assert.deepEqual(calls,["list"]);assert.equal(btn("Verlosung anlegen"),undefined);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Raid criteria are gated in real campaigns, sandbox can opt into whole-weekend estimates without writes",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),calls=[],c={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const v=createActivityCampaignView({root,getContext:()=>c,api:async req=>{calls.push(req.action);return []},today:()=>"2026-12-11"});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  const control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  v.open();await tick();btn("Neue Verlosung").click();
  assert.equal(control("Vollständige Raid-Wochenenden"),undefined);
  btn("Entwurf verwerfen").click();await tick();btn("Testen").click();
  const end=control("Ende (einschließlich)");end.value="2026-12-24";end.dispatchEvent(new dom.window.Event("change"));
  control("Raid-Wochenenden in Zielvorlagen einbeziehen").click();
  btn("Grind-Challenge").click();
  const goal=root.querySelector('[aria-label="Mindestziel Vollständige Raid-Wochenenden"]');
  assert.equal(goal.value,"2");assert.match(root.textContent,/2 volle Raid-Wochenenden/);
  assert.equal(btn("Verlosung anlegen"),undefined);
  assert.deepEqual(calls,["list","list"]);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Weighted stored Grind draw uses total ticket count and replays the same winning index without a new request",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;
 global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),calls=[],context={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const campaign={id:"saved",title:"Weighted",start:"2026-12-11",end:"2026-12-24",rules:[{metric:"donations",minimum:100}],decisions:{},revision:3,
   official:{winner:{tag:"#Q9QL",name:"Gewinner B",tickets:6},pool:[{tag:"#8PYL",name:"Spieler A",tickets:4},{tag:"#Q9QL",name:"Gewinner B",tickets:6}],ticket:9,rows:[],witness:"stored"}};
  const view=createActivityCampaignView({root,getContext:()=>context,api:async req=>{calls.push(req.action);return req.action==="list"?[campaign]:campaign}});
  view.open();await tick();
  const picker=root.querySelector("select");picker.value="saved";picker.dispatchEvent(new dom.window.Event("change"));await tick();
  assert.match(root.textContent,/10 gültige Lose/);assert.match(root.textContent,/Losindex 10 von 10/);
  assert.match(root.querySelector("[data-raffle-winner]").textContent,/Gewinner B/);
  assert.match(root.textContent,/Wer mehr Lose hat/);
  [...root.querySelectorAll("button")].find(x=>x.textContent==="Ziehung erneut ansehen").click();
  assert.match(root.querySelector("[data-raffle-winner]").textContent,/Gewinner B/);
  assert.deepEqual(calls,["list","read"]);
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});

test("Flexible Grind sandbox supports category choices, required goals and bonus limits without writes",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),calls=[],context={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const view=createActivityCampaignView({root,getContext:()=>context,api:async req=>{calls.push(req.action);return []},today:()=>"2026-12-11"});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  const control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  const set=(t,value)=>{const e=control(t);assert.ok(e,t);e.value=value;e.dispatchEvent(new dom.window.Event("change"))};
  view.open();await tick();btn("Testen").click();assert.equal(control("Teilnahmeregel").value,"all");
  for(const name of ["CWL-Sterne","CWL-Angriffe","CWL-Dreier"])assert.equal(control(name),undefined);
  set("Ende (einschließlich)","2026-12-24");btn("Aktiver Clan").click();
  assert.equal(root.querySelector('[aria-label="Mindestziel Spenden"]').value,"1800");
  set("Teilnahmeregel","flex");set("Benötigte Wahlziele","1");
  control("Bonuslose aktivieren").click();
  assert.equal(control("Grundlose").value,"4");assert.equal(control("Maximale Bonuslose").value,"2");
  assert.equal(control("Gewinngewichtung").value,"balanced");set("Gewinngewichtung","light");assert.equal(control("Maximale Bonuslose").value,"1");set("Gewinngewichtung","strong");assert.equal(control("Maximale Bonuslose").value,"4");set("Gewinngewichtung","balanced");assert.equal(control("Maximale Bonuslose").value,"2");assert.match(root.textContent,/Losgewicht/);
  assert.match(root.textContent,/Grundlose \+ .* Bonuslose/);
  set("Leistungsbonus Spenden","donations");set("Bonusziel Spenden","1800");
  assert.match(root.textContent,/Regeln noch nicht gültig/);assert.equal(btn("Testziehung starten"),undefined);
  set("Bonusziel Spenden","4000");assert.ok(btn("Testziehung starten"));
  set("Benötigte Wahlziele","9");assert.match(root.textContent,/Regeln noch nicht gültig/);assert.equal(btn("Testziehung starten"),undefined);
  set("Benötigte Wahlziele","1");assert.ok(btn("Testziehung starten"));
  set("Teilnahmeregel","all");assert.equal(control("Bonuslose aktivieren").checked,true);assert.ok(btn("Testziehung starten"));
  control("Bonuslose aktivieren").click();assert.equal(control("Bonuslose aktivieren").checked,false);assert.ok(btn("Testziehung starten"));
  for(const name of [...root.querySelectorAll(".goldpass-goal input[type=checkbox]:checked")].map(e=>e.closest("label").querySelector("span").textContent))control(name).click();
  assert.equal(btn("Testziehung starten"),undefined);
  control("Spenden").click();assert.match(control("Teilnahmeregel").selectedOptions[0].textContent,/Ziele/);
  set("Teilnahmeregel","flex");assert.ok(control("Benötigte Wahlziele"));assert.ok(btn("Testziehung starten"));
  assert.deepEqual(calls,["list"]);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Legacy Grind CWL goals remain visible and unchanged until explicitly removed, then cannot be selected again",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),calls=[],context={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  let saved={id:"legacy",title:"Legacy",start:"2026-12-12",end:"2026-12-24",rules:[{metric:"donations",minimum:100},{metric:"cwlStars",minimum:10}],decisions:{},revision:1,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  const v=createActivityCampaignView({root,getContext:()=>context,today:()=>"2026-12-10",api:async req=>{
   calls.push(req);
   if(req.action==="list")return [saved];
   if(req.action==="save")saved={...saved,title:req.title,rules:req.rules,revision:saved.revision+1};
   return saved;
  }});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  const control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  v.open();await tick();const picker=control("Verlosung");picker.value="legacy";picker.dispatchEvent(new dom.window.Event("change"));await tick();
  assert.equal(control("CWL-Sterne").checked,true);assert.equal(root.querySelector('[aria-label="Mindestziel CWL-Sterne"]').disabled,true);
  assert.equal(control("CWL-Angriffe"),undefined);
  const title=control("Name der Veranstaltung");title.value="Legacy umbenannt";title.dispatchEvent(new dom.window.Event("change"));
  btn("Änderungen speichern").click();await tick();assert.equal(saved.rules[1].metric,"cwlStars");
  control("CWL-Sterne").click();assert.equal(control("CWL-Sterne"),undefined);
  assert.ok(control("Normale CW-Sterne"));btn("Änderungen speichern").click();await tick();
  assert.deepEqual(saved.rules,[{metric:"donations",minimum:100}]);
  assert.equal(control("CWL-Sterne"),undefined);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("template keeps chosen CW metric and suggests period-specific new goals, no capital gold or raw raid goals",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const v=createActivityCampaignView({root,getContext:()=>c,api:async()=>[],today:()=>"2026-12-11"});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  const control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  v.open();await tick();btn("Testen").click();
  const end=control("Ende (einschließlich)");end.value="2026-12-24";end.dispatchEvent(new dom.window.Event("change"));
  btn("Aktiver Clan").click();control("Normale CW-Sterne").click();control("Normale CW-Angriffe").click();
  assert.equal(root.querySelector('[aria-label="Mindestziel Normale CW-Angriffe"]').value,"6");
  btn("Grind-Challenge").click();
  assert.equal(root.querySelector('[aria-label="Mindestziel Normale CW-Sterne"]'),null);
  assert.equal(root.querySelector('[aria-label="Mindestziel Normale CW-Angriffe"]').value,"7");
  assert.equal(control("Hauptstadtgold"),undefined);assert.equal(control("Raid-Angriffe"),undefined);
  assert.ok(control("Vollständige Raid-Wochenenden"));
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("All-category mode can enable performance bonuses; flexible mode shows simple count and hides advanced settings by default",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const v=createActivityCampaignView({root,getContext:()=>c,api:async()=>[],today:()=>"2026-12-11"});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  const control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  const set=(t,value)=>{const e=control(t);assert.ok(e,t);e.value=value;e.dispatchEvent(new dom.window.Event("change"))};
  v.open();await tick();btn("Testen").click();
  assert.equal(control("Teilnahmeregel").value,"all");
  assert.equal(control("Benötigte Wahlziele"),undefined);
  control("Bonuslose aktivieren").click();
  assert.equal(control("Bonuslose aktivieren").checked,true);
  assert.equal(control("Leistungsbonus Spenden").closest("details").open,false);
  set("Leistungsbonus Spenden","donations");
  assert.ok(Number(control("Bonusziel Spenden").value)>Number(root.querySelector('[aria-label="Mindestziel Spenden"]').value));
  set("Teilnahmeregel","flex");
  assert.equal(control("Benötigte Wahlziele").value,"1");
  assert.equal(control("Spenden").type,"checkbox");
  assert.ok([...root.querySelectorAll("details")].some(d=>d.querySelector("summary")?.textContent==="Einzelne Pflichtziele (optional)"&&!d.open));
  set("Teilnahmeregel","all");assert.equal(control("Bonuslose aktivieren").checked,true);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("New sources require server capabilities outside sandbox; explicit preset changes scale new source goals",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),calls=[],ctx={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  let caps={raidAvailable:false,battleAvailable:false,gamesAvailable:false};
  const v=createActivityCampaignView({root,getContext:()=>ctx,api:async req=>{calls.push(req);return []},loadCapabilities:async()=>caps,today:()=>"2026-12-11"});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  const control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  v.open();await tick();btn("Neue Verlosung").click();
  assert.equal(control("Ranked-Angriffe"),undefined);assert.equal(control("Multiplayer-Siege"),undefined);assert.equal(control("Clanspiele-Punkte"),undefined);
  btn("Entwurf verwerfen").click();await tick();btn("Testen").click();
  for(const name of ["Ranked-Angriffe","Multiplayer-Siege","Clanspiele-Punkte"])control(name).click();
  const goal=t=>root.querySelector('[aria-label="Mindestziel '+t+'"]');
  goal("Ranked-Angriffe").value="42";goal("Ranked-Angriffe").dispatchEvent(new dom.window.Event("change"));
  btn("Grind-Challenge").click();
  assert.equal(goal("Ranked-Angriffe").value,"60");assert.equal(goal("Multiplayer-Siege").value,"665");assert.equal(goal("Clanspiele-Punkte").value,"4000");
  assert.match(root.textContent,/Alle Vorschläge sind frei editierbar/);assert.match(root.textContent,/Beispiel-Fortschritt/);
  control("Bonuslose aktivieren").click();
  const gameBonus=control("Leistungsbonus Clanspiele-Punkte");gameBonus.value="clanGamesPoints";gameBonus.dispatchEvent(new dom.window.Event("change"));
  assert.equal(control("Bonusziel Clanspiele-Punkte").value,"10000");
  btn("Aktiver Clan").click();assert.equal(goal("Clanspiele-Punkte").value,"3000");assert.equal(control("Bonusziel Clanspiele-Punkte").value,"8000");
  btn("Ausgewogener Grind").click();assert.equal(goal("Clanspiele-Punkte").value,"2000");assert.equal(control("Bonusziel Clanspiele-Punkte").value,"6000");
  assert.equal(btn("Verlosung anlegen"),undefined);
  caps={raidAvailable:false,battleAvailable:true,gamesAvailable:false};
  btn("Test beenden").click();await tick();btn("Neue Verlosung").click();
  assert.ok(control("Ranked-Angriffe"));assert.ok(control("Multiplayer-Siege"));assert.equal(control("Clanspiele-Punkte"),undefined);
  caps={raidAvailable:false,battleAvailable:false,homeAvailable:true,rankedAvailable:false,legendAvailable:false,gamesAvailable:false};
  btn("Entwurf verwerfen").click();await tick();v.open();await tick();btn("Neue Verlosung").click();
  assert.ok(control("Multiplayer-Siege"));assert.ok(control("Multiplayer-Sterne"));assert.ok(control("Multiplayer-Dreier"));
  assert.equal(control("Ranked-Angriffe"),undefined);assert.equal(control("Legenden-Angriffe"),undefined);assert.equal(control("Clanspiele-Punkte"),undefined);
  assert.ok(calls.every(c=>c.action==="list"));
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Owner publication controls confirm sharing, keep stable link and clear it on context change",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>",{url:"https://example.invalid/cwl_planer/cloud-app.html"}),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),calls=[],ctx={owner:true,clanId:"A",clanTag:"#8PYL",session:1};
  const id="f4260000-0000-4000-8000-000000000003",publicId="f4260000-0000-4000-8000-000000000007";
  const saved={id,title:"Test",start:"2026-12-11",end:"2026-12-24",rules:[{metric:"donations",minimum:100}],decisions:{},revision:1,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  let published=false,confirmed=false,copied="";
  const view=createActivityCampaignView({root,getContext:()=>ctx,today:()=>"2026-12-11",api:async req=>req.action==="list"?[saved]:saved,
   publicationApi:async req=>{calls.push(req.action);if(req.action==="publish")published=true;if(req.action==="withdraw")published=false;return {published,publicId:published?publicId:null,refreshedAt:"2026-12-11T00:00:00Z"}},
   confirmPublication:async()=>confirmed,copyPublicLink:async link=>{copied=link}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  view.open();await tick();const picker=root.querySelector("select");picker.value=id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  assert.deepEqual(calls,["status"]);btn("Event veröffentlichen").click();await tick();assert.deepEqual(calls,["status"]);
  confirmed=true;btn("Event veröffentlichen").click();await tick();assert.deepEqual(calls,["status","publish"]);
  const link="https://example.invalid/cwl_planer/grind.html#event="+publicId;
  const ownerLink=link.replace("#event=","?from=planner#event=");
  assert.equal(root.querySelector("a[target='_blank']").href,ownerLink);
  btn("Link kopieren").click();await tick();assert.equal(copied,link);
  btn("Fortschritt aktualisieren").click();await tick();assert.equal(root.querySelector("a[target='_blank']").href,ownerLink);
  btn("Link deaktivieren").click();await tick();assert.equal(root.querySelector("a[target='_blank']"),null);
  assert.deepEqual(calls,["status","publish","refresh","withdraw"]);
  assert.equal(view.accessChanged({...ctx,session:2}),false);assert.equal(root.textContent,"");
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});


test("Grind editor separates panels and keeps only one participant detail card; legacy manual rules remain editable",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1};const saved={id:"legacy",title:"Test",start:"2026-12-11",end:"2026-12-24",rules:[{metric:"donations",minimum:100},{metric:"discord",minimum:true},{metric:"voted",minimum:true}],decisions:{},revision:1,rows:Array.from({length:50},(_,i)=>({tag:"#P"+i,name:"Player "+i,status:"unknown",checks:[]})),pool:[],qualified:0,unknown:50,ready:false};
 const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",api:async req=>req.action==="list"?[saved]:saved});v.open();await tick();const sel=root.querySelector("select");sel.value=saved.id;sel.dispatchEvent(new dom.window.Event("change"));await tick();
 const panel=id=>root.querySelector("[data-grind-panel="+id+"]");assert.equal(panel("event").hidden,false);assert.equal(panel("goals").hidden,true);root.querySelector("[data-section=players]").click();assert.equal(panel("players").hidden,false);assert.equal(panel("players").querySelectorAll(".goldpass-player").length,0);
 const search=root.querySelector("[aria-label='Teilnehmer suchen']");search.value="Player 49";search.dispatchEvent(new dom.window.Event("input"));assert.equal(root.querySelectorAll(".grind-owner-player-list button").length,1);root.querySelector(".grind-owner-player-list button").click();assert.equal(panel("players").querySelectorAll(".goldpass-player").length,1);assert.match(panel("players").textContent,/Discord \(dauerhaft\)/);assert.match(panel("players").textContent,/Abgestimmt \(diese Verlosung\)/);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});


test("Timed owner UI sends explicit local minutes, never manual Discord or vote rules, and preserves server lock",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
 const v=createActivityCampaignView({root,getContext:()=>c,timedAvailable:true,today:()=>"2026-12-10",clock:()=>new Date("2026-12-10T14:00:00Z"),api:async req=>{calls.push(req);if(req.action==="list")return [];return {id:req.id,title:req.title,start:req.start,end:req.end,startAt:"2026-12-11T07:00:00Z",endAt:"2026-12-24T19:00:00Z",started:false,ended:false,revision:1,rules:req.rules,decisions:{},rows:[],pool:[],qualified:0,unknown:0,ready:false}}});
 const b=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t),control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select"),set=(label,value)=>{const e=control(label);e.value=value;e.dispatchEvent(new dom.window.Event("change"))};
 v.open();await tick();b("Neue Verlosung").click();assert.ok(control("Startzeit"));assert.equal(control("Endzeit").value,"20:00");
 const originalStart=control("Start"),originalTime=control("Startzeit"),originalEndTime=control("Endzeit");
 set("Start","2026-12-11");set("Startzeit","07:30");set("Startzeit","08:00");set("Ende","2026-12-24");set("Endzeit","20:15");set("Endzeit","20:00");
 assert.equal(control("Start"),originalStart);assert.equal(control("Startzeit"),originalTime);assert.equal(control("Endzeit"),originalEndTime);
 assert.equal(originalTime.isConnected,true);assert.equal(calls.filter(r=>r.action==="create").length,0);
 assert.equal(control("Discord vertreten"),undefined);assert.equal(control("Abgestimmt / reagiert"),undefined);
 b("Verlosung anlegen").click();await tick();const req=calls.find(r=>r.action==="create");assert.equal(req.startLocal,"2026-12-11T08:00");assert.equal(req.endLocal,"2026-12-24T20:00");assert.equal(control("Startzeit").value,"08:00");assert.equal(control("Endzeit").value,"20:00");assert.equal(control("Startzeit").disabled,false);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});


test("Saved campaign picker disappears while editing and returns after discard without switching or writing",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  const saved={id:"saved",title:"Existing",start:"2026-12-11",end:"2026-12-24",rules:[{metric:"donations",minimum:100}],decisions:{},revision:1,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",api:async req=>{calls.push(req.action);return req.action==="list"?[saved]:saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t),picker=()=>root.querySelector(".grind-saved-picker");
  v.open();await tick();assert.ok(picker());btn("Neue Verlosung").click();assert.equal(picker(),null);
  btn("Entwurf verwerfen").click();await tick();assert.ok(picker());assert.deepEqual(calls,["list","list"]);
  picker().value=saved.id;picker().dispatchEvent(new dom.window.Event("change"));await tick();assert.equal(picker().value,saved.id);
  const title=root.querySelector(".grind-period-name input");title.value="Changed";title.dispatchEvent(new dom.window.Event("change"));assert.equal(picker(),null);
  btn("Entwurf verwerfen").click();await tick();assert.ok(picker());assert.deepEqual(calls,["list","list","read","list"]);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});


test("Grind deletion requires confirmation, preserves list on failure, and clears only acknowledged campaign",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  const saved={id:"saved",title:"Existing",start:"2026-12-11",end:"2026-12-24",rules:[{metric:"donations",minimum:100}],decisions:{},revision:3,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  const other={...saved,id:"other",title:"Other"};let confirmed=false,fail=true;
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",deleteAvailable:true,confirmDelete:async()=>confirmed,api:async req=>{calls.push(req);if(req.action==="list")return [saved,other];if(req.action==="delete"){if(fail)throw Error("activity_revision_conflict");return {deleted:true,id:req.id}}return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t),picker=()=>root.querySelector(".grind-saved-picker");
  v.open();await tick();picker().value=saved.id;picker().dispatchEvent(new dom.window.Event("change"));await tick();
  btn("Verlosung löschen").click();await tick();assert.equal(calls.filter(r=>r.action==="delete").length,0);
  confirmed=true;btn("Verlosung löschen").click();await tick();assert.match(root.textContent,/Stand verändert/);assert.equal(picker().value,saved.id);
  fail=false;btn("Verlosung löschen").click();await tick();assert.equal(calls.at(-1).revision,3);assert.equal(calls.at(-1).id,saved.id);assert.match(root.textContent,/Verlosung gelöscht/);assert.equal(btn("Verlosung löschen"),undefined);assert.deepEqual([...picker().options].map(o=>o.value),["","other"]);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});


test("Winner review is shown only after a draw and keeps its original receipt",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[],tag="#2PYL";
  const receipt={winner:{name:"Spieler A",tag},pool:[{name:"Spieler A",tag}],ticket:0,rows:[],witness:"fixture"};
  let saved={id:"saved",title:"Existing",start:"2026-12-01",end:"2026-12-09",rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,official:receipt,winnerReview:{status:"pending"}},confirmed=false;
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",confirmWinnerReview:async()=>confirmed,api:async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="review_winner")saved={...saved,revision:saved.revision+1,winnerReview:{status:req.discord?"confirmed":"not_confirmed"}};return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t),picker=()=>root.querySelector(".grind-saved-picker");
  v.open();await tick();assert.equal(btn("Discord bestätigen"),undefined);
  picker().value=saved.id;picker().dispatchEvent(new dom.window.Event("change"));await tick();
  assert.match(root.querySelector(".grind-winner-review").textContent,/Discord-Mitgliedschaft prüfen/);
  btn("Discord bestätigen").click();await tick();assert.equal(calls.filter(r=>r.action==="review_winner").length,0);
  confirmed=true;btn("Noch nicht bestätigt").click();await tick();assert.equal(calls.at(-1).discord,false);assert.equal(calls.at(-1).revision,2);assert.equal(btn("Noch nicht bestätigt"),undefined);assert.ok(btn("Discord bestätigen"));
  btn("Discord bestätigen").click();await tick();assert.equal(calls.at(-1).revision,3);assert.equal(calls.at(-1).discord,true);assert.match(root.querySelector(".grind-winner-review").textContent,/Discord bestätigt/);assert.equal(btn("Discord bestätigen"),undefined);assert.deepEqual(saved.official,receipt);
  assert.equal(calls.filter(r=>r.action==="draw").length,0);
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});


test("Planned timed event keeps native picker mounted, marks dirty, and refreshes on tab change; started event shows locked period",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  let now=new Date("2026-12-10T14:00:00Z");
  let saved={id:"saved",title:"Existing",start:"2026-12-11",end:"2026-12-24",startAt:"2026-12-11T07:00:00Z",endAt:"2026-12-24T19:00:00Z",started:false,ended:false,rules:[{metric:"donations",minimum:100}],decisions:{},revision:1,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  const v=createActivityCampaignView({root,getContext:()=>c,timedAvailable:true,today:()=>"2026-12-10",clock:()=>now,api:async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="save")saved={...saved,revision:2,endAt:"2026-12-24T20:00:00Z"};return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t),control=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t)?.querySelector("input,select");
  v.open();await tick();const p=root.querySelector(".grind-saved-picker");p.value=saved.id;p.dispatchEvent(new dom.window.Event("change"));await tick();
  const time=control("Endzeit");time.value="20:30";time.dispatchEvent(new dom.window.Event("input"));time.value="21:00";time.dispatchEvent(new dom.window.Event("change"));
  assert.equal(control("Endzeit"),time);assert.equal(time.isConnected,true);assert.equal(root.querySelector(".grind-saved-picker"),null);assert.equal(btn("Änderungen speichern").disabled,false);assert.ok(btn("Entwurf verwerfen"));
  btn("Ziele").click();btn("Event").click();assert.equal(control("Endzeit").value,"21:00");btn("Änderungen speichern").click();await tick();assert.equal(calls.find(r=>r.action==="save").endLocal,"2026-12-24T21:00");assert.match(root.textContent,/Änderungen gespeichert/);
  now=new Date("2026-12-11T08:00:00Z");v.open();await tick();assert.equal(control("Startzeit").disabled,true);assert.equal(control("Endzeit").disabled,true);assert.match(root.textContent,/Zeitraum und Grundstruktur sind seit Eventbeginn gesperrt/);assert.equal(btn("Änderungen speichern").disabled,true);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Owner replacement requires explicit confirmation, then shows current winner and prior receipt",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  const a={name:"Spieler A",tag:"#2PYL"},b={name:"Spieler B",tag:"#Q9QL"},receipt={winner:a,pool:[a,b],ticket:0,rows:[],witness:"fixture"};
  let saved={id:"saved",title:"Existing",start:"2026-12-01",end:"2026-12-09",rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,official:receipt,replacementDraws:[],winnerReview:{status:"not_confirmed"}},confirmed=false;
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",confirmReplacement:async(campaign,draw,reason)=>{assert.equal(draw.winner.tag,a.tag);assert.equal(reason,"declined");return confirmed},api:async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="replace_winner")saved={...saved,revision:3,replacementDraws:[{winner:b,pool:[b],ticket:0,witness:"new"}],winnerReview:{status:"pending"}};return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  v.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  root.querySelector('[aria-label="Grund für Nachziehung"]').value="declined";btn("Ersatz ziehen").click();await tick();assert.equal(calls.filter(r=>r.action==="replace_winner").length,0);
  root.querySelector('[aria-label="Grund für Nachziehung"]').value="declined";confirmed=true;btn("Ersatz ziehen").click();await tick();assert.equal(calls.at(-1).title,"declined");assert.equal(calls.at(-1).revision,2);assert.match(root.querySelector(".grind-winner-review").textContent,/Spieler B/);assert.match(root.textContent,/Spieler A · Gewinn verfallen/);assert.equal(btn("Ersatz ziehen"),undefined);assert.deepEqual(saved.official,receipt);
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});

test("Exhausted pool may be closed only after explicit owner confirmation",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  const a={name:"Spieler A",tag:"#2PYL"},receipt={winner:a,pool:[a],ticket:0,rows:[],witness:"fixture"};
  let saved={id:"saved",title:"Existing",start:"2026-12-01",end:"2026-12-09",rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,official:receipt,replacementDraws:[],winnerReview:{status:"not_confirmed"}},confirmed=false;
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",confirmUnawarded:async()=>confirmed,api:async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="close_unawarded")saved={...saved,revision:3,winnerReview:{status:"unawarded"}};return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  v.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  assert.equal(btn("Ersatz ziehen"),undefined);btn("Ohne Gewinnvergabe abschließen").click();await tick();assert.equal(calls.filter(r=>r.action==="close_unawarded").length,0);
  confirmed=true;btn("Ohne Gewinnvergabe abschließen").click();await tick();assert.equal(calls.at(-1).revision,2);assert.match(root.querySelector(".grind-winner-review").textContent,/ohne Gewinnvergabe abgeschlossen/);assert.equal(btn("Discord bestätigen"),undefined);assert.equal(btn("Ohne Gewinnvergabe abschließen"),undefined);assert.deepEqual(saved.official,receipt);
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});

test("Draw status distinguishes event end, grace, evidence review, empty pool and server-ready",async()=>{
 const {grindDrawStatus}=await import("../cwl-activity-campaign-view.mjs");
 const c={endAt:"2026-12-10T19:00:00Z",drawReadyAfter:"2026-12-10T19:30:00Z",ready:false,unknown:50,pool:[]};
 const at=(s,extra={})=>({ended:true,now:Date.parse("2026-12-10T"+s+"Z"),...extra});
 assert.equal(grindDrawStatus(c,at("18:59:00",{ended:false})).kind,"active");
 const grace=grindDrawStatus(c,at("19:29:00"));assert.equal(grace.kind,"grace");assert.match(grace.detail,/20:30 Uhr/);assert.equal(grace.allowed,false);
 assert.equal(grindDrawStatus(c,at("19:30:00")).kind,"review");
 assert.equal(grindDrawStatus({...c,unknown:0,pendingBonus:1},at("19:30:00")).kind,"review");
 assert.equal(grindDrawStatus({...c,unknown:0},at("19:30:00")).kind,"empty");
 assert.equal(grindDrawStatus({...c,unknown:0,pool:[{tag:"#2PYL"}]},at("19:30:00")).kind,"waiting");
 assert.equal(grindDrawStatus({...c,ready:true},at("19:29:00")).allowed,false);
 assert.equal(grindDrawStatus({...c,ready:true},at("19:30:00")).allowed,true);
 assert.equal(grindDrawStatus({...c,ready:true},at("19:30:00",{dirty:true})).allowed,false);
});
test("Owner automatically reads at grace boundary without drawing or overwriting unsaved decisions",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>",{pretendToBeVisual:true}),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  let now=new Date("2026-12-10T19:29:59.900Z"),active=true;
  const saved={id:"saved",title:"Test",start:"2026-12-10",end:"2026-12-10",startAt:"2026-12-10T17:33:00Z",endAt:"2026-12-10T19:00:00Z",drawReadyAfter:"2026-12-10T19:30:00Z",started:true,ended:true,rules:[{metric:"donations",minimum:100}],decisions:{},revision:1,rows:[],pool:[],qualified:0,unknown:50,ready:false};
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",clock:()=>now,autoRefresh:true,isActive:()=>active,api:async req=>{calls.push(req);return req.action==="list"?[saved]:saved}});
  v.open();await tick();const p=root.querySelector(".grind-saved-picker");p.value=saved.id;p.dispatchEvent(new dom.window.Event("change"));await tick();
  const status=()=>root.querySelector(".grind-draw-status");
  assert.equal(status().dataset.drawState,"grace");assert.match(status().textContent,/Frühestmögliche Ziehung:.*20:30 Uhr/);
  now=new Date("2026-12-10T19:30:00.500Z");await new Promise(r=>setTimeout(r,850));await tick();
  assert.equal(calls.filter(r=>r.action==="read").length,2);assert.equal(calls.filter(r=>r.action==="draw").length,0);assert.equal(status().dataset.drawState,"review");
  active=false;v.accessChanged(null);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Owner closes resolved empty campaign only after confirmation and preserves final read",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];let confirmed=false;
  let saved={id:"saved",title:"Test",start:"2026-12-01",end:"2026-12-09",rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,rows:[{tag:"#2PYL",name:"A",status:"excluded",checks:[]}],pool:[],qualified:0,unknown:0,ready:false,witness:"fixture"};
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",confirmEmpty:async()=>confirmed,api:async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="close_empty")saved={...saved,revision:3,closedAt:"2026-12-10T19:30:00Z"};return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  v.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  root.querySelector("[data-section=players]").click();
  assert.ok(btn("Ohne Gewinner abschließen"));btn("Ohne Gewinner abschließen").click();await tick();assert.equal(calls.filter(r=>r.action==="close_empty").length,0);
  confirmed=true;btn("Ohne Gewinner abschließen").click();await tick();assert.equal(calls.at(-1).revision,2);assert.equal(calls.at(-1).witness,"fixture");assert.match(root.textContent,/Ohne Gewinner abgeschlossen/);assert.equal(btn("Gewinner offiziell ziehen"),undefined);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Ended timed event shows owner-only diagnostic summary without changing eligibility",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  const saved={id:"saved",title:"Test",start:"2026-12-08",end:"2026-12-09",startAt:"2026-12-08T10:00:00Z",endAt:"2026-12-09T10:00:00Z",ended:true,started:true,rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,rows:[{tag:"#2PYL",name:"A",status:"unknown",checks:[]}],pool:[],qualified:0,unknown:1,ready:false,witness:"fixture"};
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",api:async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="coverage_review")return {id:saved.id,revision:2,witness:"fixture",diagnosticOnly:true,rows:[{tag:"#2PYL",name:"A",status:"unknown",donations:{reason:"missing_baseline"}}]};return saved}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  v.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  root.querySelector("[data-section=players]").click();btn("Offene Nachweise prüfen").click();await tick();
  assert.match(root.textContent,/1 × Spenden: Anfangsnachweis fehlt/);assert.match(root.textContent,/1 Accounts geprüft/);
  assert.equal(btn("Gewinner offiziell ziehen").disabled,true);assert.equal(calls.at(-1).action,"coverage_review");assert.equal(calls.at(-1).witness,"fixture");
  assert.equal(calls.some(r=>r.action==="save"||r.action==="draw"),false);
  btn("Fortschritt neu laden").click();await tick();assert.doesNotMatch(root.textContent,/1 × Spenden: Anfangsnachweis fehlt/);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Confirmed-only fallback requires explicit approval after diagnostics, leaves drawing separate",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];let confirm=false;
  let saved={id:"saved",title:"Test",start:"2026-12-08",end:"2026-12-09",startAt:"2026-12-08T10:00:00Z",endAt:"2026-12-09T10:00:00Z",drawReadyAfter:"2026-12-09T10:30:00Z",ended:true,started:true,rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,rows:[{tag:"#2PYL",name:"A",status:"unknown",checks:[]},{tag:"#G9QL",name:"B",status:"qualified",checks:[]}],pool:[{tag:"#G9QL",name:"B",tickets:1}],qualified:1,unknown:1,ready:false,witness:"fixture"};
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",clock:()=>new Date("2026-12-10T12:00:00Z"),confirmConfirmedReview:async()=>confirm,api:async req=>{
   calls.push(req);if(req.action==="list")return [saved];if(req.action==="coverage_review")return {id:saved.id,revision:2,witness:"fixture",diagnosticOnly:true,rows:[{tag:"#2PYL",name:"A",status:"unknown",donations:{reason:"missing_baseline"}}]};
   if(req.action==="confirmed_review")saved={...saved,revision:3,unknown:0,ready:true,witness:"next"};return saved;
  }});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  v.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  root.querySelector("[data-section=players]").click();assert.equal(btn("Nur belegte Lose übernehmen"),undefined);
  btn("Offene Nachweise prüfen").click();await tick();assert.ok(btn("Nur belegte Lose übernehmen"));btn("Nur belegte Lose übernehmen").click();await tick();
  assert.equal(calls.some(r=>r.action==="confirmed_review"),false);
  confirm=true;btn("Nur belegte Lose übernehmen").click();await tick();
  assert.equal(calls.at(-1).action,"confirmed_review");assert.equal(calls.at(-1).confirmed,true);assert.equal(calls.at(-1).witness,"fixture");assert.equal(calls.some(r=>r.action==="draw"),false);
  assert.equal(btn("Gewinner offiziell ziehen").disabled,false);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});

test("Private report inbox is scoped to selected campaign and does not change event rules",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[],reportCalls=[];
  const saved={id:"saved",title:"Test",start:"2026-12-11",end:"2026-12-28",rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  const item={id:"report",playerName:"Spieler A",area:"donations",description:"Fehlende Spenden <script>test</script>",createdAt:"2026-12-11T10:00:00Z",dataAsOf:"2026-12-11T09:55:00Z",resolvedAt:null};
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-11",api:async req=>{calls.push(req);return req.action==="list"?[saved]:saved;},reportApi:async req=>{reportCalls.push(req);if(req.action==="resolve")item.resolvedAt="2026-12-11T11:00:00Z";if(req.action==="reopen")item.resolvedAt=null;return [{...item}]}});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t);
  v.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  btn("Meldungen laden").click();await tick();assert.match(root.textContent,/1 offene Meldungen/);assert.ok(root.textContent.includes(item.description));assert.equal(root.querySelector("script"),null);
  btn("Als erledigt markieren").click();await tick();assert.match(root.textContent,/0 offene Meldungen/);btn("Wieder öffnen").click();await tick();assert.match(root.textContent,/1 offene Meldungen/);
  assert.deepEqual(reportCalls.map(r=>r.action),["list","resolve","reopen"]);assert.ok(reportCalls.every(r=>r.id===saved.id&&r.context.clanId===c.clanId&&r.context.session===c.session));assert.equal(calls.some(r=>r.action==="save"||r.action==="draw"),false);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});


test("Prize handover is capability-gated, explicitly confirmed, revision-bound and separate from Discord and draw",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),old=global.document,oldMedia=global.matchMedia;global.document=dom.window.document;global.matchMedia=()=>({matches:true});
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[],tag="#2PYL";
  const receipt={winner:{name:"Spieler A",tag},pool:[{name:"Spieler A",tag}],ticket:0,rows:[],witness:"fixture"};
  let saved={id:"saved",title:"Existing",start:"2026-12-01",end:"2026-12-09",rules:[{metric:"donations",minimum:100}],decisions:{},revision:2,official:receipt,winnerReview:{status:"pending"}},consent=false,capable=false;
  const v=createActivityCampaignView({root,getContext:()=>c,today:()=>"2026-12-10",loadCapabilities:async()=>({handoverAvailable:capable}),confirmWinnerReview:async()=>true,confirmHandover:async()=>consent,api:async req=>{
    calls.push(req);
    if(req.action==="list")return [saved];
    if(req.action==="review_winner")saved={...saved,revision:3,winnerReview:{status:"confirmed"}};
    if(req.action==="confirm_handover"){assert.equal(req.revision,3);assert.equal(req.confirmed,true);saved={...saved,revision:4,winnerReview:{status:"confirmed",handedAt:"2026-12-10T12:00:00Z"}}}
    return saved;
  }});
  const btn=t=>[...root.querySelectorAll("button")].find(x=>x.textContent===t),pick=async()=>{const p=root.querySelector(".grind-saved-picker");p.value=saved.id;p.dispatchEvent(new dom.window.Event("change"));await tick()};
  v.open();await tick();await pick();assert.equal(btn("Goldpass übergeben"),undefined);
  btn("Discord bestätigen").click();await tick();assert.equal(btn("Goldpass übergeben"),undefined);assert.equal(saved.winnerReview.handedAt,undefined);
  capable=true;v.accessChanged(null);v.open();await tick();await pick();assert.ok(btn("Goldpass übergeben"));
  btn("Goldpass übergeben").click();await tick();assert.equal(calls.filter(r=>r.action==="confirm_handover").length,0);
  consent=true;btn("Goldpass übergeben").click();await tick();assert.equal(calls.filter(r=>r.action==="confirm_handover").length,1);assert.equal(btn("Goldpass übergeben"),undefined);assert.match(root.textContent,/Goldpass übergeben ·/);assert.deepEqual(saved.official,receipt);assert.equal(calls.filter(r=>r.action==="draw"||r.action==="replace_winner").length,0);
 }finally{if(old===undefined)delete global.document;else global.document=old;if(oldMedia===undefined)delete global.matchMedia;else global.matchMedia=oldMedia;dom.window.close()}
});

test("Active Grind goal editor requires reduction, reason, fresh preview and explicit apply",async()=>{
 const {createActivityCampaignView}=await import("../cwl-activity-campaign-view.mjs"),dom=new JSDOM("<main id='root'></main>"),old=global.document;
 global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),c={owner:true,clanId:"A",clanTag:"#8PYL",session:1},calls=[];
  let now=new Date("2026-12-13T10:00:00Z");
  let saved={id:"saved",title:"Grind",start:"2026-12-11",end:"2026-12-28",startAt:"2026-12-11T11:00:00Z",endAt:"2026-12-28T19:00:00Z",started:true,ended:false,rules:[{metric:"homeAttacks",minimum:205},{metric:"donations",minimum:100}],decisions:{},revision:3,rows:[],pool:[],qualified:0,unknown:0,ready:false};
  const api=async req=>{calls.push(req);if(req.action==="list")return [saved];if(req.action==="preview_targets")return {preview:true,revision:saved.revision,before:{qualified:0,tickets:0},after:{qualified:1,tickets:4}};if(req.action==="adjust_targets"){assert.equal(req.revision,3);saved={...saved,revision:4,rules:saved.rules.map(r=>r.metric==="homeAttacks"?{...r,minimum:req.changes[0].minimum}:r)};return {preview:false,revision:4}}return saved};
  const view=createActivityCampaignView({root,getContext:()=>c,timedAvailable:true,homeAvailable:true,today:()=>"2026-12-13",clock:()=>now,api});
  const btn=t=>[...root.querySelectorAll("button")].find(b=>b.textContent===t);
  const write=(e,value)=>{e.value=value;e.dispatchEvent(new dom.window.Event("input"))};
  view.open();await tick();const picker=root.querySelector(".grind-saved-picker");picker.value=saved.id;picker.dispatchEvent(new dom.window.Event("change"));await tick();
  btn("Ziele").click();btn("Eventziele anpassen").click();
  const field=()=>root.querySelector(".grind-target-adjustment input[type=number]"),reason=()=>root.querySelector(".grind-target-adjustment textarea");
  assert.equal(btn("Ziele verbindlich anpassen").disabled,true);
  write(field(),"206");write(reason(),"Wir passen das Ziel für eine faire Teilnahme an.");
  assert.equal(btn("Auswirkungen prüfen").disabled,true);
  write(field(),"150");assert.equal(btn("Auswirkungen prüfen").disabled,false);
  btn("Auswirkungen prüfen").click();await tick();assert.match(root.querySelector(".grind-target-adjustment").textContent,/0 → 1 qualifiziert/);
  write(field(),"149");assert.equal(btn("Ziele verbindlich anpassen").disabled,true);
  write(field(),"150");btn("Auswirkungen prüfen").click();await tick();assert.equal(btn("Ziele verbindlich anpassen").disabled,false);
  assert.equal(calls.filter(r=>r.action==="adjust_targets").length,0);
  btn("Ziele verbindlich anpassen").click();await tick();assert.equal(saved.rules[0].minimum,150);assert.equal(saved.rules[1].minimum,100);
  assert.equal(calls.filter(r=>r.action==="adjust_targets").length,1);assert.equal(calls.filter(r=>r.action==="save").length,0);assert.match(root.textContent,/Zielanpassung gespeichert/);
  now=new Date("2026-12-28T20:00:00Z");view.open();await tick();assert.equal(btn("Eventziele anpassen"),undefined);
 }finally{if(old===undefined)delete global.document;else global.document=old;dom.window.close()}
});
