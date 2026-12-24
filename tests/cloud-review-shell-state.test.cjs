"use strict";
// getReviewDraft() of cloud-sync.mjs feeds the plan release panel of the new shell. Executes the real function body with stubbed state.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"..","cloud-sync.mjs"),"utf8");
const start=src.indexOf(" getReviewDraft(){"),end=src.indexOf(" // Same functions as the plan panel buttons",start);
assert.ok(start>0&&end>start,"getReviewDraft present");
const body=src.slice(start,end).trim().replace(/,\s*$/,"");
function make(state){
 const factory=new Function("S",`const {role,planSuggestions,user,planReview,clanId,planReviewPeople,changedSerial,locked,paused,planningOk}=S;
  const planIsLocked=()=>locked,currentSeason=()=>"2026-12",isConfirmedReviewPause=()=>paused;
  const storage={getPlanningState:()=>({ok:planningOk})},buildSuggestionProposal=()=>({}),suggestionChanges=x=>x.lines||["Änderung"];
  return {${body}};`);
 return Object.assign({active:true},factory(state));
}
const sug=(id,author,status,extra={})=>({id,author_id:author,status,cycle_id:"c1",submitted_at:"2026-12-19T10:00:00Z",lines:["Tag 1: A statt B"],...extra});
const base={user:{id:"u-vize"},planReview:{season:"2026-12",cycle_id:"c1"},clanId:"clan",planReviewPeople:new Map([["u-vize","Anna"],["u-x","Bob"]]),changedSerial:null,locked:true,paused:false,planningOk:true,
 planSuggestions:[sug("a","u-vize","pending"),sug("b","u-x","pending"),sug("c","u-vize","accepted")]};
test("Owner sieht die offenen Vorschlaege aller, mit Autorname; nur ausstehende",()=>{
 const r=make({...base,role:"owner"}).getReviewDraft();
 assert.equal(r.isOwner,true);assert.equal(r.isEditor,false);
 assert.deepEqual(r.suggestions.map(s=>[s.id,s.author]),[["a","Anna"],["b","Bob"]]);
});
test("Vize sieht nur die eigenen Vorschlaege mit Status, ohne Autorname",()=>{
 const r=make({...base,role:"editor"}).getReviewDraft();
 assert.equal(r.isEditor,true);assert.equal(r.isOwner,false);
 assert.deepEqual(r.suggestions.map(s=>[s.id,s.status,s.author]),[["a","pending",null],["c","accepted",null]]);
 assert.equal(r.pending,1);
});
test("Beobachter, fremde Saison und inaktive Cloud liefern keine Vorschlaege",()=>{
 assert.deepEqual(make({...base,role:"viewer"}).getReviewDraft().suggestions,[]);
 assert.deepEqual(make({...base,role:"owner",planReview:{season:"2026-11",cycle_id:"c1"}}).getReviewDraft().suggestions,[]);
 const off=make({...base,role:"owner"});off.active=false;assert.deepEqual(off.getReviewDraft().suggestions,[]);assert.equal(off.getReviewDraft().isOwner,false);
});
test("Pause nach CWL-Ende und Planungskonflikte werden gemeldet",()=>{
 assert.equal(make({...base,role:"owner",paused:true}).getReviewDraft().paused,true);
 assert.equal(make({...base,role:"owner",planningOk:false}).getReviewDraft().planningOk,false);
});

// --- Notifications to the shell: every save status change and every review change must reach it, also without a render of the app.
function fnSource(name){
 const i=src.indexOf("function "+name+"(");assert.ok(i>=0,name);
 let depth=0,j=src.indexOf("{",i);const start=j;
 for(;j<src.length;j++){const c=src[j];if(c==="{")depth++;else if(c==="}"){depth--;if(depth===0)break}}
 return src.slice(i,j+1);
}
test("status() meldet jeden Speicherstatus an die Shell (ohne renderAll), Fehler und Konflikt werden gesetzt",()=>{
 const body=fnSource("status");
 const nodes={saveBadge:{className:"",title:"",textContent:""}};
 const notes=[];
 const f=new Function("S",`let lastSaveStatus={text:"",error:false,conflict:false};const notes=S.notes,nodes=S.nodes;
  const window={CWLLegacy:{notify:()=>notes.push(JSON.stringify(lastSaveStatus))}};
  const text=(id,v)=>{nodes[id].textContent=v},$=id=>nodes[id];
  with(S){${body}}
  return {status:(...a)=>{with(S){return status(...a)}},get last(){return lastSaveStatus}};`);
 const S={blocked:false,remotePending:false,notes,nodes};
 const m=f(S);
 m.status("Cloud: gespeichert");m.status("Cloud: Speichern fehlgeschlagen",true);
 S.blocked=true;m.status("Cloud: Konflikt – neu laden",true);
 assert.equal(notes.length,3,"jeder Wechsel wird gemeldet");
 assert.deepEqual(notes.map(n=>JSON.parse(n)),[{text:"Cloud: gespeichert",error:false,conflict:false},{text:"Cloud: Speichern fehlgeschlagen",error:true,conflict:false},{text:"Cloud: Konflikt – neu laden",error:true,conflict:true}]);
 assert.match(nodes.saveBadge.className,/cloud-conflict-link/);
});
test("renderPlanReview meldet Freigabe-/Vorschlagswechsel (z. B. per Realtime) einmal je Aenderung an die Shell",()=>{
 const i=src.indexOf("function renderPlanReview(){"),j=src.indexOf('const panel=$("planReviewPanel")',i);
 const head=src.slice(i,j);
 assert.match(head,/getReviewDraft/);assert.match(head,/notify/);
 const notes=[];let state={locked:false,n:0};
 const run=new Function("S",`let lastReviewNotice="";const cloud={getReviewDraft:()=>({planReleased:S.state.locked,n:S.state.n})};const window={CWLLegacy:{notify:()=>S.notes.push(1)}};
  ${head} return;}
  return renderPlanReview;`.replace("return;}\n  return renderPlanReview;","}\n  return renderPlanReview;").replace("const panel=","const panel="));
 const S={state,notes};
 const render=new Function("S",`let lastReviewNotice="";const cloud={getReviewDraft:()=>({planReleased:S.state.locked,n:S.state.n})};const window={CWLLegacy:{notify:()=>S.notes.push(1)}};
  ${head} }
  return renderPlanReview;`)(S);
 render();render();assert.equal(notes.length,1,"unveraendert: keine Doppelmeldung");
 S.state={locked:true,n:0};render();assert.equal(notes.length,2,"Freigabe geaendert");
 S.state={locked:true,n:1};render();assert.equal(notes.length,3,"neuer Vorschlag");
});
