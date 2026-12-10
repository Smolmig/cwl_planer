"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../cwl-public-grind.mjs");
const fixture=()=>({schema:1,id:"demo-event-1",title:"Grind",start:"2026-12-11",end:"2026-12-24",phase:"running",
 goals:[{metric:"donations",minimum:1000}],players:[
 {id:"player-0001",name:"Berta",status:"qualified",tickets:4,bonusPending:false,choices:{met:1,minimum:1,required:[]},progress:[{metric:"donations",value:1200,coverage:"lower_bound"}]},
 {id:"player-0002",name:"Anton",status:"pending",tickets:0,bonusPending:false,progress:[{metric:"donations",value:null,coverage:"unknown"}]}],totalTickets:4,winner:null});
test("public model preserves unknown and confirmed lower bounds; ignores unexpected metadata",async()=>{
 const {normalizePublicGrind:f,progressPresentation:p}=await load(),raw=fixture();
 raw.players[0].decision={note:"private"};raw.players[0].groupKey="secret";raw.internal="secret";
 const e=f(raw);assert.equal(p(e.players[0].progress[0]).percent,100);
 assert.equal(p(e.players[0].progress[0]).text,"Mind. 1200 / 1000");
 assert.equal(p(e.players[1].progress[0]).percent,null);
 assert.equal(Object.hasOwn(e.players[0],"decision"),false);
 assert.equal(Object.hasOwn(e.players[0],"groupKey"),false);
 assert.equal(Object.hasOwn(e,"internal"),false);
});
test("public model rejects invalid counts, private goals, premature winners and duplicates",async()=>{
 const {normalizePublicGrind:f}=await load();
 for(const modify of [
 x=>x.goals[0].metric="discord",
 x=>x.goals[0].metric="cwlStars",
 x=>x.players[1].progress[0].value=0,
 x=>x.players[1].tickets=1,
 x=>x.totalTickets=5,
 x=>x.winner={id:"player-0001"},
 x=>x.players[1].id=x.players[0].id,
 x=>x.start="2026-02-31"
 ]){const x=fixture();modify(x);assert.throws(()=>f(x),/invalid_public_grind/);}
 const x=fixture();x.phase="drawn";x.winner={id:"player-0001",name:"forged"};
 assert.deepEqual(f(x).winner,{id:"player-0001",name:"Berta"});
 x.winner.id="player-0002";assert.throws(()=>f(x));
});
test("player selection is event-scoped, validated, clearable and safe without storage",async()=>{
 const {normalizePublicGrind:f,readSelection:r,writeSelection:w,filterPlayers:filter}=await load(),e=f(fixture()),map=new Map();
 const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 assert.equal(r(e,storage),null);assert.equal(w(e,storage,"player-0001"),true);
 assert.equal(r(e,storage),"player-0001");
 assert.equal(filter(e,"","player-0001")[0].name,"Berta");
 assert.equal(filter(e,"ANT","player-0001")[0].name,"Anton");
 assert.equal(r({...e,id:"demo-event-2"},storage),null);
 assert.equal(w(e,storage,"not-a-player"),false);
 assert.equal(w(e,storage,null),true);assert.equal(r(e,storage),null);
 assert.equal(r(e,{getItem(){throw Error("blocked")}}),null);assert.equal(w(e,null,"player-0001"),false);
});
