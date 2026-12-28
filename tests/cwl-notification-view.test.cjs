"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const view=import("../cwl-notification-view.mjs");
const html=fs.readFileSync(path.join(__dirname,"..","cloud-app.html"),"utf8");
const at="2026-12-03T19:00:00Z";
const row=(id,actor="b")=>({id,actor_id:actor,event_type:"profile_updated",created_at:at,details:{spieleraenderungen:[{name:"<Spieler>",felder:{fixed:[false,true]}}]}});
async function fixture(storage){
 const {createCwlNotificationView}=await view;
 const dom=new JSDOM(html,{url:"https://example.test/cloud-app.html"}),doc=dom.window.document;
 const dialog=doc.getElementById("cwlNotificationDialog");
 // jsdom lacks native modal methods; browser geometry and focus need UAT.
 dialog.showModal=()=>dialog.setAttribute("open","");dialog.close=()=>dialog.removeAttribute("open");
 let ctx={account:"a",clan:"c",role:"owner",epoch:1},opened=0;
 const actualStorage=storage||dom.window.localStorage;
 const controller=createCwlNotificationView({doc,context:()=>ctx,storage:actualStorage,onOpenAudit:()=>opened++});
 const get=id=>doc.getElementById(id);
 const accept=(events,extra={})=>controller.accept({scope:ctx,epoch:ctx.epoch,events,people:[{user_id:"b",display_name:"Vize"}],complete:true,...extra});
 return {dom,doc,get,accept,controller,storage:actualStorage,ctx:()=>ctx,setCtx:c=>{ctx=c},opened:()=>opened};
}
test("header uses authorized rows, counts only new entries, marks visible items and preserves read status",async()=>{
 const f=await fixture();try{
  const {get,accept,controller}=f,button=get("cwlNotificationButton"),count=get("cwlNotificationCount");
  assert.equal(button.hidden,true);accept([row(1)]);
  assert.equal(button.hidden,false);assert.equal(count.hidden,true);
  accept([row(2),row(1),row(3,"a")]);assert.equal(count.textContent,"1");
  button.click();assert.equal(get("cwlNotificationDialog").open,true);
  assert.match(get("cwlNotificationList").textContent,/<Spieler> · Fix: Nein → Ja/);
  assert.equal(get("cwlNotificationList").querySelector("spieler"),null);
  get("cwlNotificationAction").click();assert.match(get("cwlNotificationList").textContent,/Kein offener/);
  assert.equal(get("cwlNotificationMarkAll").disabled,true);
  get("cwlNotificationAll").click();get("cwlNotificationMarkAll").click();assert.equal(count.hidden,true);
  controller.reset();accept([row(2),row(1)]);assert.equal(count.hidden,true);
  button.click();get("cwlNotificationAudit").click();assert.equal(f.opened(),1);assert.equal(get("cwlNotificationDialog").open,false);
  for(let i=0;i<f.storage.length;i++){const value=f.storage.getItem(f.storage.key(i));assert.doesNotMatch(value,/Spieler|Vize/)}
 }finally{f.dom.window.close()}
});
test("scope loss clears dialog and rejects late snapshots, pending proposals stay actionable after reading",async()=>{
 const f=await fixture();try{
  const {get,accept,controller}=f;
  const review={cycle_id:"cycle",locked:true,locked_by:"b",locked_at:at};
  const suggestions=[{id:"s1",cycle_id:"cycle",author_id:"b",status:"pending",submitted_at:at}];
  accept([row(1)],{review,suggestions});get("cwlNotificationButton").click();get("cwlNotificationAction").click();
  assert.match(get("cwlNotificationList").textContent,/Freigabe prüfen/);assert.equal(get("cwlNotificationMarkAll").disabled,true);
  const old=f.ctx();controller.reset();f.setCtx({...old,role:"viewer",epoch:2});
  controller.accept({scope:old,epoch:old.epoch,events:[row(2)],review,suggestions,complete:true});
  assert.equal(get("cwlNotificationButton").hidden,true);assert.equal(get("cwlNotificationDialog").open,false);assert.equal(get("cwlNotificationList").textContent,"");
  accept([row(3)],{review,suggestions});assert.doesNotMatch(get("cwlNotificationList").textContent,/Planungsvorschlag/);
  accept([row(4)],{complete:false});assert.equal(get("cwlNotificationButton").hidden,true);
 }finally{f.dom.window.close()}
});
test("blocked browser storage does not prevent notification use",async()=>{
 const f=await fixture({getItem(){throw Error("denied")},setItem(){throw Error("denied")}});try{
  f.accept([row(1)]);f.accept([row(2),row(1)]);
  assert.equal(f.get("cwlNotificationCount").textContent,"1");assert.match(f.get("cwlNotificationNote").textContent,/nur für diese Sitzung/);
 }finally{f.dom.window.close()}
});

test("Mark visible in Handlungsbedarf never marks hidden ordinary notifications",async()=>{
 const f=await fixture();try{
  const review={cycle_id:"cycle",locked:true,locked_by:"b",locked_at:at};
  f.accept([row(1)],{review});
  f.accept([row(2),row(1)],{review,suggestions:[{id:"s2",cycle_id:"cycle",author_id:"b",status:"pending",submitted_at:at}]});
  const commands=f.controller.commands;
  assert.equal(f.controller.model().unreadCount,2);
  assert.equal(commands.setFilter("action").ok,true);
  assert.equal(f.controller.model().entries.length,1);
  assert.equal(commands.markVisible().ok,true);
  assert.equal(f.controller.model().unreadCount,1);
  commands.setFilter("all");
  assert.deepEqual(f.controller.model().entries.filter(e=>e.unread).map(e=>e.key),["event:2"]);
 }finally{f.dom.window.close()}
});
