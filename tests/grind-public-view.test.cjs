"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{JSDOM}=require("jsdom");
const tick=()=>new Promise(r=>setImmediate(r));
const id="f4260000-0000-4000-8000-000000000007",a="a".repeat(24),b="b".repeat(24);
function fixture(){return {schemaVersion:1,title:"Grind Test",start:"2026-12-10",end:"2027-01-06",refreshedAt:new Date().toISOString(),rules:[{metric:"donations",minimum:100}],totalTickets:4,participants:[
{id:a,name:"Alpha",status:"qualified",tickets:4,checks:[{metric:"donations",minimum:100,value:120,status:"met",coverage:"lower_bound"}],sources:{donations:{lastObservedAt:"2026-12-10T12:00:00Z"}}},
{id:b,name:"Beta <script>",status:"unknown",tickets:0,checks:[{metric:"donations",minimum:100,value:null,status:"unknown"}]}]}}
test("Anonymous progress remembers player, filters participants, refreshes and fails closed on withdrawal",async()=>{
 const {mountGrindPublic}=await import("../grind-public-view.mjs");const dom=new JSDOM("<main id='root'></main>",{url:"https://example.invalid/grind.html#event="+id});
 const root=dom.window.document.getElementById("root"),calls=[];let data=fixture();
 const read=async event=>{calls.push(event);if(data instanceof Error)throw data;return data};
 let view=mountGrindPublic({root,read,win:dom.window});
 await tick();assert.equal(root.querySelectorAll(".people .card").length,2);assert.equal(calls[0],id);assert.equal(root.querySelector("script"),null);
 root.querySelector(".people button").click();assert.match(root.querySelector(".mine").textContent,/Alpha/);
 const search=root.querySelector("input[type=search]");search.value="beta";search.dispatchEvent(new dom.window.Event("input"));assert.equal(root.querySelectorAll(".people .card").length,1);assert.match(root.querySelector(".people").textContent,/Beta/);
 view.destroy();view=mountGrindPublic({root,read,win:dom.window});await tick();assert.match(root.querySelector(".mine").textContent,/Alpha/);
 data=new Error("network");await view.refresh();assert.match(root.textContent,/veraltet/);assert.match(root.textContent,/Alpha/);
 data=null;await view.refresh();assert.match(root.textContent,/deaktiviert/);assert.doesNotMatch(root.textContent,/Alpha/);
 view.destroy();dom.window.close();
});
test("Public official result validates winning index; no random winner and malformed data rejected",async()=>{
 const {validatePublicSnapshot,eventIdFromHash}=await import("../grind-public-view.mjs");
 assert.equal(eventIdFromHash("#event="+id),id);assert.equal(eventIdFromHash("#event=invalid"),null);
 const x=fixture();x.official={winnerId:a,ticket:3,pool:[{id:a,name:"Alpha",tickets:4}]};assert.equal(validatePublicSnapshot(x),x);
 assert.throws(()=>validatePublicSnapshot({...x,official:{...x.official,winnerId:b}}));assert.throws(()=>validatePublicSnapshot({...x,totalTickets:5}));
 assert.throws(()=>validatePublicSnapshot({...x,official:{...x.official,pool:[{id:a,tickets:2},{id:a,tickets:2}]}}),/invalid_official_pool/);
});

test("Replacement public chain preserves original tickets and rejects rerolls, altered weights and wrong winner",async()=>{
 const {validatePublicSnapshot}=await import("../grind-public-view.mjs");
 const x=fixture();x.participants[0].tickets=3;x.participants[1].tickets=1;
 x.official={winnerId:a,ticket:0,pool:[{id:a,tickets:3},{id:b,tickets:1}]};
 x.prizeStatus="pending";x.replacementDraws=[{winnerId:b,ticket:0,drawnAt:new Date().toISOString(),pool:[{id:b,tickets:1}]}];
 assert.equal(validatePublicSnapshot(x),x);
 for(const round of [{...x.replacementDraws[0],winnerId:a},{...x.replacementDraws[0],ticket:1},{...x.replacementDraws[0],pool:[{id:b,tickets:2}]},{...x.replacementDraws[0],pool:x.official.pool}])assert.throws(()=>validatePublicSnapshot({...x,replacementDraws:[round]}),/invalid_replacement/);
 assert.throws(()=>validatePublicSnapshot({...x,replacementDraws:[...x.replacementDraws,...x.replacementDraws]}),/invalid_replacement/);
});

test("Unawarded public result must have exhausted the pool",async()=>{
 const {validatePublicSnapshot}=await import("../grind-public-view.mjs");const x=fixture();x.official={winnerId:a,ticket:0,pool:[{id:a,tickets:4}]};x.prizeStatus="unawarded";assert.equal(validatePublicSnapshot(x),x);
 x.participants[0].tickets=3;x.participants[1].tickets=1;x.official.pool=[{id:a,tickets:3},{id:b,tickets:1}];assert.throws(()=>validatePublicSnapshot(x),/invalid_unawarded_pool/);
});

test("Empty closure is distinct from a draw, rejects unresolved or ticketed result",async()=>{
 const {validatePublicSnapshot,mountGrindPublic}=await import("../grind-public-view.mjs");
 const x=fixture();x.totalTickets=0;x.participants=x.participants.map(p=>({...p,status:"excluded",tickets:0}));x.closedAt=new Date().toISOString();
 assert.equal(validatePublicSnapshot(x),x);
 assert.throws(()=>validatePublicSnapshot({...x,participants:[{...x.participants[0],status:"unknown"},x.participants[1]]}),/invalid_empty_closure/);
 assert.throws(()=>validatePublicSnapshot({...x,closedAt:"invalid"}),/invalid_empty_closure/);
 const dom=new JSDOM("<main id='root'></main>",{url:"https://example.invalid/grind.html#event="+id});
 const root=dom.window.document.getElementById("root"),view=mountGrindPublic({root,read:async()=>x,win:dom.window});
 await tick();assert.match(root.textContent,/Ohne Gewinner abgeschlossen/);assert.doesNotMatch(root.textContent,/Gewinnlos|Ziehung ansehen/);
 view.destroy();dom.window.close();
});

test("Public target revision history is optional and rejects malformed or increased targets",async()=>{
 const {validatePublicSnapshot}=await import("../grind-public-view.mjs"),x=fixture();
 const change={revision:2,at:new Date().toISOString(),reason:"Test einer fairen Zielanpassung",changes:[{metric:"donations",kind:"goal",before:120,after:100}]};
 assert.equal(validatePublicSnapshot(x),x);
 assert.equal(validatePublicSnapshot({...x,ruleChanges:[change]}).ruleChanges[0],change);
 for(const malformed of [{...change,reason:""},{...change,changes:[{...change.changes[0],after:130}]},{...change,changes:[{...change.changes[0],kind:"policy"}]}])assert.throws(()=>validatePublicSnapshot({...x,ruleChanges:[malformed]}),/invalid_rule_changes/);
});

test("Public actual prize handover requires an official confirmed draw and a later timestamp",async()=>{
 const {validatePublicSnapshot}=await import("../grind-public-view.mjs"),x=fixture();
 x.official={winnerId:a,ticket:0,drawnAt:"2026-12-28T19:30:00Z",pool:[{id:a,tickets:4}]};
 x.prizeStatus="confirmed";
 assert.equal(validatePublicSnapshot(x),x);
 assert.equal(validatePublicSnapshot({...x,prizeHandedAt:"2026-12-29T12:00:00Z"}).prizeStatus,"confirmed");
 for(const bad of [{...x,prizeHandedAt:"2026-12-27T00:00:00Z"},{...x,prizeHandedAt:"invalid"},{...x,prizeStatus:"pending",prizeHandedAt:"2026-12-29T12:00:00Z"},{...x,official:null,prizeStatus:null,prizeHandedAt:"2026-12-29T12:00:00Z"}])assert.throws(()=>validatePublicSnapshot(bad),/invalid_prize_handover/);
});

test("Optional public player tags are valid distinct Clash tags, not account refs",async()=>{
 const {validatePublicSnapshot}=await import("../grind-public-view.mjs"),x=fixture();
 assert.equal(validatePublicSnapshot(x),x);
 x.participants[0].playerTag="#2Y00JYRVC";x.participants[1].playerTag="#G2L8U0202";
 assert.equal(validatePublicSnapshot(x),x);
 for(const tag of ["#2Y00JYRVC","<script>","#ABC",42,"2Y00JYRVC"]){
  const bad={...x,participants:[x.participants[0],{...x.participants[1],playerTag:tag}]};
  assert.throws(()=>validatePublicSnapshot(bad),/invalid_player_tags/);
 }
 assert.equal(validatePublicSnapshot({...x,participants:[x.participants[0],{...x.participants[1],playerTag:null}]}).participants[1].playerTag,null);
});

test("Only a matching legacy ref suffix is masked. Absence and rejoin never change the pool",async()=>{
 const {validatePublicSnapshot}=await import("../grind-public-view.mjs");
 const data=fixture(), first=data.participants[0];
 first.playerTag="#PYL02";
 for(const [name,awayLong,expected] of [
  ["Alpha",false,"Alpha"],["Spieler aaaaaa",true,"Name nicht erfasst"],
  ["Alpha",true,"Alpha"],["Nova",false,"Nova"],["",null,"Name nicht erfasst"],
  ["Spieler bbbbbb",true,"Spieler bbbbbb"],["Nova",false,"Nova"]
 ]){
  const before={...first,name,awayLong};
  const result=validatePublicSnapshot({...data,participants:[before,data.participants[1]]});
  assert.deepEqual(result.participants,[{...before,name:expected},data.participants[1]]);
  assert.equal(result.totalTickets,4);
 }
});
