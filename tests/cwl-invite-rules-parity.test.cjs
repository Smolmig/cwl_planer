"use strict";
// Einladungs-/Zugangs-Gates vs the EXECUTED originals of cloud-sync.mjs (v1.74.0).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const src=fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8");
const R=require(path.join(root,"cwl-plan-rules.js"));
function extract(name,async=false){
  const start=src.search(new RegExp("^"+(async?"async ":"")+"function "+name+"\\(","m"));
  assert.ok(start>=0,"legacy function "+name+" not found in cloud-sync.mjs (renamed? update docs/APP_SHELL_PARITY_MATRIX.md)");
  let i=src.indexOf("){",start)+1,depth=0;
  for(let j=i;j<src.length;j++){const c=src[j];if(c==="{")depth++;else if(c==="}"&&--depth===0)return src.slice(start,j+1)}
  throw new Error("unbalanced "+name);
}
const isInviteCodeLine=src.match(/^const isInviteCode=.*;$/m)[0];
// The page functions read their fields and then call a "...With" function taking explicit values (shared with the app shell): load both.
const hasWith=name=>new RegExp("^async function "+name+"With\\(","m").test(src);
const load=(name,env,async=true)=>new Function("env","with(env){"+isInviteCodeLine+"\n"+extract(name,async)+"\n"+(hasWith(name)?extract(name+"With",true):"")+";return "+name+"}")({notifyAccount(){},...env});
const SENTINEL="REACHED_RPC";
const inputs={cloudInviteKind:{value:"single"},cloudInviteRole:{value:"viewer"},cloudInviteDuration:{value:"30d"},cloudInviteLabel:{value:""},cloudJoinName:{value:""}};
async function run(fn,...a){try{await fn(...a);return null}catch(e){return e.message}}

test("isInviteCode / createInviteGate equal the executed originals",async()=>{
  const codes=["","abc",null,undefined,"a".repeat(12),"a".repeat(24),"a".repeat(11),"a".repeat(13),"a-_B1".repeat(2)+"xy","äöü".repeat(4),"a".repeat(25),12345678901234];
  const ref=new Function(isInviteCodeLine+"\nreturn isInviteCode")();
  for(const c of codes)assert.equal(R.isInviteCode(c),ref(c),String(c));
  for(const role of ["owner","editor","viewer","guest",undefined])for(const kind of ["reusable","single"])for(const label of ["","  ","Gruppe A"," x ".repeat(5),"y".repeat(60),"y".repeat(61),"  "+"y".repeat(60)+"  "]){
    let args=null;
    const el=id=>({"cloudInviteKind":{value:kind},"cloudInviteLabel":{value:label},"cloudInviteRole":{value:"viewer"},"cloudInviteDuration":{value:"30d"}})[id];
    const env={role,clanId:"c1",$:el,sb:{rpc:async(n,a)=>{args=[n,a];throw Error(SENTINEL)}},toggle(){},text(){},inviteUrlForCode:x=>x,loadAccessList:async()=>{}};
    const old=await run(load("createInvite",env));
    const gate=R.createInviteGate({role,reusable:kind==="reusable",label});
    if(gate.ok){assert.equal(old,SENTINEL,JSON.stringify({role,kind,label}));assert.equal(args[0],"cwl_create_copyable_invite");
      assert.equal(args[1].p_reusable,gate.reusable);assert.equal(args[1].p_label,gate.label,"label only for group links, empty = null");assert.equal(args[1].p_duration,gate.reusable?"30d":"7d")}
    else assert.equal(old,gate.error,JSON.stringify({role,kind,label}));
  }
});

test("joinInviteGate equals the executed joinInvite (code validity, name rules, RPC choice)",async()=>{
  for(const code of ["","bad","a".repeat(12),"a".repeat(24),"a".repeat(13)])for(const name of ["",  "  ","Ingame","y".repeat(60),"y".repeat(61)]){
    let call=null;
    const input={cloudJoinName:{value:name}};
    const env={clanId:null,ensureSaved:async()=>{},pendingInviteCode:()=>R.isInviteCode(code)?code:"",$:id=>input[id]||{value:""},sb:{rpc:async(n,a)=>{call=[n,a];throw Error(SENTINEL)}}};
    const old=await run(load("joinInvite",env));
    const gate=R.joinInviteGate({code:R.isInviteCode(code)?code:"",name});
    if(gate.ok){assert.equal(old,SENTINEL,JSON.stringify({code,name}));assert.equal(call[0],gate.rpc);assert.deepEqual(call[1],{p_code:code,p_name:gate.name})}
    else assert.equal(old,gate.error,JSON.stringify({code,name}));
  }
});

test("unblockGate equals the executed unblockAccessMember (owner any, Vize only own block on a viewer)",async()=>{
  for(const role of ["owner","editor","viewer",undefined])for(const blocked_role of ["viewer","editor",undefined])for(const blocked_by of ["u1","u2",undefined])for(const userId of ["u1",undefined]){
    const member={display_name:"X",user_id:"t",blocked_role,blocked_by};
    const env={role,user:userId===undefined?{id:undefined}:{id:userId},clanId:"c",storage:{confirmAction:async()=>{throw Error(SENTINEL)},toast(){}},sb:{rpc:async()=>({})}};
    const old=await run(load("unblockAccessMember",env),"c",member);
    const gate=R.unblockGate({role,member,userId});
    if(userId===undefined&&role==="editor"){assert.equal(gate.ok,false,"unknown own user id never matches a missing blocker (stricter than the old app, which compared undefined===undefined)");continue}
    if(gate.ok)assert.equal(old,SENTINEL,JSON.stringify({role,blocked_role,blocked_by,userId}));
    else assert.equal(old,gate.error,JSON.stringify({role,blocked_role,blocked_by,userId}));
  }
});
