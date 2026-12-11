"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const own="#2PYL",player="#G9QL",enemy="#8PYL";
function snapshot(season,tag=own){
 return {season,clanTag:tag,warCount:5,rounds:[{day:1,available:true,state:"warEnded",warTag:"#2PY0",teamSize:1,
 clan:{tag,members:[{tag:player,name:"<img src=x onerror=alert(1)>",attacks:[{attackerTag:player,defenderTag:enemy,stars:3,destructionPercentage:100}]}]},
 opponent:{tag:"#Q9QL",members:[{tag:enemy}]}}]};
}
test("Preview selects own-clan evidence without summing archive and live snapshots",async()=>{
 const {raffleSeasons}=await import("../cwl-goldpass-view.mjs");
 const s=snapshot("2026-11");
 const p={cwlLive:s,archives:[{sourceSeason:"2026-11",cwlLive:s,createdAt:5,days:5},
  {sourceSeason:"2026-10",cwlLive:snapshot("2026-10"),createdAt:4,days:5},
  {sourceSeason:"2026-09",cwlLive:snapshot("2026-09","#P9QL"),createdAt:3,days:5}]};
 const rows=raffleSeasons(p,own);
 assert.deepEqual(rows.map(x=>x.season),["2026-11","2026-10"]);
 assert.equal(rows[0].players[0].attacks,1);
});
test("Owner preview recalculates without mutating profile and clears on loss of access",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),before=global.document;
 global.document=dom.window.document;
 try{
  const profile={cwlLive:snapshot("2026-11"),archives:[]},original=JSON.stringify(profile);
  let context={owner:true,clanId:"A",clanTag:own};
  const root=document.getElementById("root"),view=createGoldpassPreview({root,getProfile:()=>profile,getContext:()=>context});
  assert.equal(view.open(),true);
  assert.match(root.textContent,/Keine offizielle Ziehung möglich/);
  assert.match(root.textContent,/0 Lose insgesamt/);
  const minimum=[...root.querySelectorAll("label")].find(x=>x.textContent==="Mindestanzahl").querySelector("input");
  minimum.value="1";minimum.dispatchEvent(new dom.window.Event("input"));
  assert.match(root.textContent,/4 Lose insgesamt/);
  assert.equal(root.querySelector("img"),null);
  assert.match(root.textContent,/4 Lose = 1 Los für Angriffe \+ 3 Lose für Dreier/);
  assert.equal(root.querySelector("details").open,false);
  root.querySelector("details").open=true;
  const numberInputs=root.querySelectorAll('input[type="number"]');
  const triple=[...root.querySelectorAll("label")].find(x=>x.textContent==="Bonus je 3★-Angriff").querySelector("input");
  triple.value="4";triple.dispatchEvent(new dom.window.Event("input"));
  assert.match(root.textContent,/5 Lose insgesamt/);
  const organizer=[...root.querySelectorAll("label")].find(x=>x.textContent==="Veranstalter").querySelector("input");
  organizer.checked=true;organizer.dispatchEvent(new dom.window.Event("change"));
  assert.match(root.textContent,/Veranstalter ausgeschlossen/);
  assert.match(root.textContent,/0 Lose insgesamt/);
  assert.equal(JSON.stringify(profile),original);
  context={owner:false,clanId:"A",clanTag:own};
  assert.equal(view.open(),false);assert.equal(root.textContent,"");
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});

test("Saved server preview gates official draw; confirmation, reload and immutable result",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const {DEFAULT_RAFFLE_RULES,rafflePreview}=await import("../cwl-goldpass-core.mjs");
 const dom=new JSDOM("<main id='root'></main>"),before=global.document;
 global.document=dom.window.document;
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 try{
  const profile={cwlLive:snapshot("2026-11"),archives:[]},original=JSON.stringify(profile);
  const context={owner:true,clanId:"A",clanTag:own,session:1};
  const e={complete:true,warCount:5,ended:5,players:[{tag:player,name:"Spieler",appearances:5,attacks:5,stars:15,one:0,two:0,three:5,missed:0}]};
  let saved={revision:0,rules:{...DEFAULT_RAFFLE_RULES},eligibility:{},organizerConfirmed:false};
  const calls=[];let confirmed=false;
  const response=()=>({...saved,evidence:e,preview:rafflePreview(e,saved.rules,saved.eligibility),witness:"witness-"+saved.revision});
  const api=async request=>{
   calls.push(request);
   if(request.action==="save"){
    assert.equal(request.expectedRevision,saved.revision);
    saved={revision:saved.revision+1,rules:request.rules,eligibility:request.eligibility,organizerConfirmed:request.organizerConfirmed};
   }
   if(request.action==="draw"){
    assert.equal(request.expectedWitness,"witness-"+saved.revision);
    const official={version:1,winnerName:"Spieler",winnerTag:player,drawnAt:"2026-11-25T20:00:00Z",
     rules:saved.rules,evidence:e,preview:response().preview,witness:request.expectedWitness,ticket:0};
    saved={...saved,revision:saved.revision+1,official};
   }
   return response();
  };
  const root=document.getElementById("root"),view=createGoldpassPreview({root,getProfile:()=>profile,getContext:()=>context,
   api,listSeasons:async()=>["2026-11","2026-10"],confirmDraw:async()=>confirmed});
  const button=text=>[...root.querySelectorAll("button")].find(b=>b.textContent===text);
  assert.equal(view.open(),true);await tick();
  assert.equal(root.querySelector("select").options.length,2);
  assert.equal(button("Offiziell ziehen").disabled,true);
  const oldCrypto=global.crypto; if(!oldCrypto)global.crypto=require("node:crypto").webcrypto;
  const beforeTestCalls=calls.length;
  button("Testziehung starten").click();
  assert.match(root.textContent,/TESTZIEHUNG – UNVERBINDLICH/);
  assert.equal(calls.length,beforeTestCalls);
  assert.equal(saved.revision,0);
  const organizer=[...root.querySelectorAll("label")].find(x=>x.textContent.startsWith("Veranstalter geprüft")).querySelector("input");
  organizer.checked=true;organizer.dispatchEvent(new dom.window.Event("change"));
  assert.equal(button("Offiziell ziehen").disabled,true);
  button("Regeln speichern").click();await tick();
  assert.equal(button("Offiziell ziehen").disabled,false);
  button("Offiziell ziehen").click();await tick();
  assert.equal(calls.filter(x=>x.action==="draw").length,0);
  confirmed=true;button("Offiziell ziehen").click();await tick();
  assert.equal(calls.filter(x=>x.action==="draw").length,1);
  assert.match(root.textContent,/OFFIZIELLES ERGEBNIS/);
  assert.equal(button("Regeln speichern"),undefined);assert.equal(button("Offiziell ziehen"),undefined);
  assert.equal(JSON.stringify(profile),original);
  view.open();await tick();assert.match(root.textContent,/OFFIZIELLES ERGEBNIS/);
  assert.equal(calls.filter(x=>x.action==="draw").length,1);
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});
test("A pending server response cannot repopulate the Goldpass view after account change",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const dom=new JSDOM("<main id='root'></main>"),before=global.document;global.document=dom.window.document;
 try{
  let context={owner:true,clanId:"A",clanTag:own,session:1},resolveRequest;
  const root=document.getElementById("root"),view=createGoldpassPreview({root,getProfile:()=>({cwlLive:snapshot("2026-11"),archives:[]}),
    getContext:()=>context,api:()=>new Promise(resolve=>{resolveRequest=resolve})});
  view.open();assert.ok(resolveRequest);
  context={...context,session:2};assert.equal(view.accessChanged(context),false);
  resolveRequest({revision:2,rules:{},eligibility:{},official:{winnerName:"Old private result"}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(root.textContent,"");
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});

test("historical template deliberately applies complete rules, leaves eligibility decisions and requires Save",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const {DEFAULT_RAFFLE_RULES,RAFFLE_PRESETS,rafflePreview}=await import("../cwl-goldpass-core.mjs");
 const dom=new JSDOM("<main id='root'></main>"),before=global.document;global.document=dom.window.document;
 try{
  const root=document.getElementById("root"),e={complete:true,ended:5,warCount:5,players:[{tag:player,name:"Player",appearances:5,attacks:5,stars:15,one:0,two:0,three:5}]};
  let stored={revision:1,rules:{...DEFAULT_RAFFLE_RULES},eligibility:{[player]:{discord:true}},organizerConfirmed:true};
  const calls=[],api=async q=>{calls.push(q);if(q.action==="save")stored={...stored,revision:2,rules:q.rules,eligibility:q.eligibility};return {...stored,evidence:e,preview:rafflePreview(e,stored.rules,stored.eligibility),witness:"w"}};
  const view=createGoldpassPreview({root,getProfile:()=>({cwlLive:snapshot("2026-11")}),getContext:()=>({owner:true,clanId:"A",clanTag:own}),api});
  view.open();await new Promise(r=>setImmediate(r));
  const preset=()=>[...root.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="october"));
  assert.equal(preset().value,"custom");assert.match(root.textContent,/11 Lose insgesamt/);assert.equal(stored.rules.base,1);
  preset().value="october";preset().dispatchEvent(new dom.window.Event("change"));
  assert.match(root.textContent,/5 Lose insgesamt/);assert.equal(stored.rules.base,1);assert.equal(calls.length,1);
  const button=t=>[...root.querySelectorAll("button")].find(b=>b.textContent===t);
  assert.equal(button("Offiziell ziehen").disabled,true);
  button("Regeln speichern").click();await new Promise(r=>setImmediate(r));
  assert.deepEqual(stored.rules,RAFFLE_PRESETS.october);assert.equal(stored.eligibility[player].discord,true);assert.equal(calls.filter(q=>q.action==="draw").length,0);
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});

test("New draft recommended threshold and missed rule can be saved before complete evidence",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const {RAFFLE_PRESETS,rafflePreview}=await import("../cwl-goldpass-core.mjs");
 const dom=new JSDOM("<main></main>"),before=global.document;global.document=dom.window.document;
 try{
  const e={complete:false,ended:1,warCount:5,players:[{tag:player,name:"Spieler",appearances:1,attacks:1,stars:3,one:0,two:0,three:1,missed:0}]};
  let saved={revision:0,rules:RAFFLE_PRESETS.balanced,eligibility:{},organizerConfirmed:false};
  const calls=[],api=async q=>{calls.push(q);if(q.action==="save")saved={revision:1,rules:q.rules,eligibility:q.eligibility,organizerConfirmed:q.organizerConfirmed};return {...saved,evidence:e,preview:rafflePreview(e,saved.rules,saved.eligibility),witness:"w"}};
  const root=document.querySelector("main"),view=createGoldpassPreview({root,getProfile:()=>({cwlLive:snapshot("2026-11")}),getContext:()=>({owner:true,clanId:"A",clanTag:own}),api});
  view.open();await new Promise(r=>setImmediate(r));
  const button=t=>[...root.querySelectorAll("button")].find(b=>b.textContent===t);
  assert.match(root.textContent,/0 Lose insgesamt/);assert.equal(button("Offiziell ziehen").disabled,true);
  assert.equal(saved.revision,0);assert.equal(calls.length,1);
  button("Regeln speichern").click();await new Promise(r=>setImmediate(r));
  assert.deepEqual(saved.rules,RAFFLE_PRESETS.fair);assert.equal(button("Offiziell ziehen").disabled,true);
  assert.equal(calls.filter(q=>q.action==="draw").length,0);
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});

test("Compact owner participant pages are local-only and keep all tickets and hidden decisions",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const {RAFFLE_PRESETS,rafflePreview}=await import("../cwl-goldpass-core.mjs");
 const dom=new JSDOM("<main></main>"),before=global.document;global.document=dom.window.document;
 try{
  const e={season:"2026-11",complete:true,ended:5,warCount:5,players:Array.from({length:21},(_,i)=>({tag:"#2P"+("0289PYLQGRJCUV"[i%14])+("0289PYLQGRJCUV"[Math.floor(i/14)]),name:"Spieler "+String(i).padStart(2,"0"),appearances:5,attacks:5,stars:15,one:0,two:0,three:5,missed:0}))};
  let saved={revision:1,rules:{...RAFFLE_PRESETS.fair},eligibility:{},organizerConfirmed:true};const calls=[];
  const root=document.querySelector("main"),view=createGoldpassPreview({root,getProfile:()=>({cwlLive:snapshot("2026-11")}),getContext:()=>({owner:true,clanId:"A",clanTag:own}),api:async q=>{calls.push(q);if(q.action==="save")saved={revision:2,rules:q.rules,eligibility:q.eligibility,organizerConfirmed:q.organizerConfirmed};return {...saved,evidence:e,preview:rafflePreview(e,saved.rules,saved.eligibility),witness:"w"}}});
  view.open();await new Promise(r=>setImmediate(r));const btn=t=>[...root.querySelectorAll("button")].find(b=>b.textContent===t),visible=()=>[...root.querySelectorAll(".goldpass-compact-player:not([hidden])")];
  assert.equal(visible().length,8);assert.match(root.textContent,/420 Lose insgesamt/);
  btn("Weiter").click();assert.match(root.querySelector(".goldpass-list-pager").textContent,/Seite 2 von 3/);
  const search=root.querySelector('input[type=search]');search.value="Spieler 20";search.dispatchEvent(new dom.window.Event("input"));assert.equal(visible().length,1);assert.match(visible()[0].textContent,/Spieler 20/);
  const exclusion=[...visible()[0].querySelectorAll("label")].find(x=>x.textContent==="Ausschließen").querySelector("input");exclusion.checked=true;exclusion.dispatchEvent(new dom.window.Event("change"));assert.match(root.textContent,/400 Lose insgesamt/);
  search.value="";search.dispatchEvent(new dom.window.Event("input"));assert.equal(visible().length,8);assert.equal(calls.length,1);btn("Regeln speichern").click();await new Promise(r=>setImmediate(r));assert.equal(saved.eligibility[e.players[20].tag].excluded,true);assert.equal(calls.filter(q=>q.action==="draw").length,0);
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});

test("CWL common weights and template are visible; advanced settings and conditions preserve values",async()=>{
 const {createGoldpassPreview}=await import("../cwl-goldpass-view.mjs");
 const dom=new JSDOM("<main></main>"),before=global.document;global.document=dom.window.document;
 try{
  const root=document.querySelector("main"),view=createGoldpassPreview({root,getProfile:()=>({cwlLive:snapshot("2026-11")}),getContext:()=>({owner:true,clanId:"A",clanTag:own})});view.open();
  const field=t=>[...root.querySelectorAll("label")].find(x=>x.querySelector("span")?.textContent===t);
  assert.equal(root.querySelectorAll(".goldpass-setup-panel").length,2);
  assert.equal(field("Vorlage").closest("details"),null);assert.equal(field("Lose je Angriff").closest("details"),null);assert.equal(field("Bonus je 3★-Angriff").closest("details"),null);
  assert.equal(field("Bonus je 1★-Angriff").closest("details").open,false);
  assert.equal(field("Discord-Bestätigung erforderlich").closest(".goldpass-condition-checks")!==null,true);
  const min=field("Mindestanzahl").querySelector("input");min.value="1";min.dispatchEvent(new dom.window.Event("input"));
  const weight=field("Bonus je 3★-Angriff").querySelector("input");weight.value="4";weight.dispatchEvent(new dom.window.Event("input"));
  assert.match(root.textContent,/5 Lose insgesamt/);
  assert.match(root.textContent,/Neu laden \(Entwurf verwerfen\)/);
  assert.equal(root.querySelector(".goldpass-advanced").open,false);
 }finally{if(before===undefined)delete global.document;else global.document=before;dom.window.close()}
});
