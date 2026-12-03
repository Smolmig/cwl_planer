"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const core=import("../cwl-notification-core.mjs");
const scope={account:"a",clan:"c",role:"owner"},at="2026-12-03T19:00:00Z";
const event=(id,details,extra={})=>({id,actor_id:"b",event_type:"profile_updated",created_at:at,details,...extra});
const changed={spieleraenderungen:[{name:"Spieler A",felder:{statuses:[["auto","must"],["out","must"]],fixed:[false,true]}}]};
test("only concrete foreign changes, not technical or equal-value audit rows",async()=>{
 const {projectCwlNotifications:p}=await core;
 const rows=[event(1,changed),event(2,{bereiche:["cwlLive","updatedAt"]}),event(3,{bereiche:[]}),event(4,changed,{actor_id:"a"}),event(5,{spieleraenderungen:[{felder:{fixed:[true,true]}}]}),event(6,changed,{clan_id:"other"}),event(7,{spieleraenderungen:[{felder:{statuses:[["auto"],["__proto__"]]}}]})];
 const result=p({scope,events:rows});assert.equal(result.length,1);assert.deepEqual(result[0].lines,["Spieler A · Tag 1: AUTO → RAUS","Spieler A · Fix: Nein → Ja"]);assert.equal(result[0].key,"event:1");
});
test("duplicate event IDs collapse; inconsistent records fail closed, shared revision is not identity",async()=>{
 const {projectCwlNotifications:p}=await core;
 const a=event(1,changed,{revision:5}),b=event(2,changed,{revision:5});
 assert.equal(p({scope,events:[a,a,b]}).length,2);
 assert.deepEqual(p({scope,events:[a,event(1,{plan_geaendert:true}),a]}),[]);
});
test("current owner review only, editor sees own decision, viewer no proposal data",async()=>{
 const {projectCwlNotifications:p}=await core;
 const review={cycle_id:"cycle",locked:true,locked_by:"b",locked_at:at};
 const suggestions=[{id:"one",cycle_id:"cycle",author_id:"b",status:"pending",submitted_at:at},{id:"two",cycle_id:"cycle",author_id:"a",status:"accepted",submitted_at:at,decided_by:"b",decided_at:at},{id:"old",cycle_id:"old",author_id:"b",status:"pending",submitted_at:at}];
 const owner=p({scope,review,suggestions});assert.equal(owner.filter(e=>e.action).length,1);assert.ok(owner.some(e=>e.key==="proposal:one:submitted"));assert.ok(owner.every(e=>!e.key.includes("old")));
 const editor=p({scope:{...scope,role:"editor"},review,suggestions});assert.ok(editor.some(e=>e.key==="proposal:two:decision"));assert.ok(editor.every(e=>!e.key.includes("one")));assert.equal(editor.some(e=>e.action),false);
 const viewer=p({scope:{...scope,role:"viewer"},review,suggestions});assert.ok(viewer.every(e=>!e.key.startsWith("proposal:")));
});
test("read baseline, late event, repeated snapshot and explicit marking",async()=>{
 const {projectCwlNotifications:p,updateNotificationReadState:u}=await core;
 const first=p({scope,events:[event(1,changed)]});
 const baseline=u({scope,entries:first,complete:true});assert.deepEqual(baseline.unread,[]);
 const entries=p({scope,events:[event(2,changed),event(1,changed)]});
 const next=u({scope,previous:baseline.state,entries,complete:true});assert.deepEqual(next.unread,["event:2"]);
 const again=u({scope,previous:next.state,entries,complete:true});assert.deepEqual(again.unread,["event:2"]);
 const read=u({scope,previous:again.state,entries,complete:true,markRead:["event:2","foreign"]});assert.deepEqual(read.unread,[]);assert.ok(!read.state.read.includes("foreign"));
});
test("scope switch, incomplete responses, invalid context and no payload persistence",async()=>{
 const {projectCwlNotifications:p,updateNotificationReadState:u}=await core;
 const entries=p({scope,events:[event(1,changed)]});
 const base=u({scope,entries,complete:true});assert.deepEqual(Object.keys(base.state).sort(),["read","scope"]);
 assert.equal(u({scope,previous:base.state,entries,complete:false}).available,false);
 for(const other of [{...scope,account:"b"},{...scope,clan:"d"},{...scope,role:"viewer"}]){
  const n=u({scope:other,previous:base.state,entries,complete:true});assert.notEqual(n.state.scope,base.state.scope);assert.deepEqual(n.unread,[]);
 }
 assert.deepEqual(p({scope:{...scope,role:"bad"},events:[event(1,changed)]}),[]);
});
