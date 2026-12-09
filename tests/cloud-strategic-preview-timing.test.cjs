"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.resolve(__dirname,"../cloud-sync.mjs"),"utf8");
const a=source.indexOf("async function loadStrategicPilot("),b=source.indexOf("function strategicAnchor(",a);
assert.ok(a>=0&&b>a);
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject}}
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const calls=[],first=deferred(),cap=deferred(),history=deferred(),live=deferred(),last=deferred(),capLast=deferred(),worker=deferred();
 let membership=0,capability=0,now=0,current={key:"clan",token:"rev",ready:true,clanId:"A",clanTag:"#PYL",phase:"daily",season:"2026-12"};
 const expected={...current};
 const ctx=vm.createContext({
  strategicContext:()=>current,user:{id:"u"},role:"owner",strategicPilotEnabled:false,
  performance:{now:()=>now},structuredClone,Date,Worker:function(){},
  sb:{from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:()=>{calls.push("membership");return (++membership===1?first:last).promise}})})})}),
   functions:{invoke:(name,req)=>{calls.push("projection");assert.equal(req.body.clanId,"A");return live.promise}}},
  refreshBetaGrant:()=>{calls.push("capability");return (++capability===1?cap:capLast).promise},
  loadModule:async()=>{calls.push("module");return {preparePilotInput:()=>({members:[]}),buildPilotPreview:()=>{throw Error("unexpected fallback")}}},
  storage:{getProfile:()=>({}),getPlannedLineups:()=>[]},
  stats:{readStrategicHistory:()=>{calls.push("history");return history.promise}},
  runStrategicPreviewInWorker:payload=>{calls.push("solver");assert.equal(payload.projection.marker,true);return worker.promise},
  expected,report:()=>{},window:{}
 });
 vm.runInContext(source.slice(a,b).replace('import("./cwl-strategic-pilot.mjs")','loadModule()'),ctx);
 return {calls,first,cap,history,live,last,capLast,worker,run:()=>vm.runInContext('loadStrategicPilot("balanced",expected,null,report,true)',ctx),advance:ms=>{now+=ms},change:()=>{current={...current,token:"other"}}};
}
const membershipOk={data:{role:"owner"},error:null};
const projectionOk={data:{ok:true,active:true,clanTag:"#PYL",season:"2026-12",strategic:{marker:true}},error:null};
test("preview overlaps independent gates, retains historical cutoff and rechecks access before solver",async()=>{
 const f=fixture(),p=f.run();
 assert.deepEqual(f.calls,["membership","capability","module"]);
 f.advance(100);f.first.resolve(membershipOk);await tick();assert.ok(!f.calls.includes("history"));
 f.advance(50);f.cap.resolve(true);await tick();assert.equal(f.calls.at(-1),"history");assert.ok(!f.calls.includes("projection"));
 f.advance(500);f.history.resolve({asOf:100});await tick();assert.equal(f.calls.at(-1),"projection");
 f.advance(800);f.live.resolve(projectionOk);await tick();assert.deepEqual(f.calls.slice(-2),["membership","capability"]);
 f.advance(50);f.last.resolve(membershipOk);await tick();assert.ok(!f.calls.includes("solver"));
 f.advance(50);f.capLast.resolve(true);await tick();assert.equal(f.calls.at(-1),"solver");
 f.advance(200);f.worker.resolve({kind:"daily"});const result=await p;
 assert.equal(result.previewTiming.totalMs,1750);assert.equal(result.previewTiming.historyMs,500);assert.equal(result.previewTiming.projectionMs,800);assert.equal(result.previewTiming.solverMs,200);
});
test("scope change and access revocation prevent new evidence or computation",async()=>{
 const f=fixture(),p=f.run();f.change();f.first.resolve(membershipOk);f.cap.resolve(true);
 await assert.rejects(p,/strategic_access|strategic_context_changed/);assert.ok(!f.calls.includes("history"));
 const g=fixture(),q=g.run();g.first.resolve(membershipOk);g.cap.resolve(true);await tick();
 g.history.resolve({asOf:100});await tick();g.live.resolve(projectionOk);await tick();
 g.last.resolve(membershipOk);g.capLast.resolve(false);await assert.rejects(q,/strategic_access/);assert.ok(!g.calls.includes("solver"));
});
