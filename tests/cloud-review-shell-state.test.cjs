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
