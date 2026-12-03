"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const sync=read("cloud-sync.mjs"),html=read("cloud-app.html");
const start=sync.indexOf("function createManualRecomputeController("),end=sync.indexOf("const manualRecompute=createManualRecomputeController",start);
assert.ok(start>=0&&end>start);
function fixture(){
 let time=100000,refreshes=0,view={};
 let ctx={key:"A/4",clan:"A",revision:4,cycle:"C",ready:true,online:true};
 const requests=[];
 const controller=vm.runInNewContext(sync.slice(start,end)+"\ncreateManualRecomputeController",{})({
  context:()=>ctx,rpc:(name,args)=>new Promise(resolve=>requests.push({name,args,resolve})),
  render:v=>{view=v},refresh:()=>{refreshes++},now:()=>time
 });
 const resolve=(i,data,error=null)=>requests[i].resolve({data,error});
 const receipt=(status,extra={})=>({requestId:"req",status,revision:4,cycleId:"C",...extra});
 async function init(){const p=controller.poll();resolve(0,null);await p}
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 return {controller,requests,resolve,receipt,init,settle,view:()=>view,refreshes:()=>refreshes,
  advance:ms=>time+=ms,context:next=>{ctx=next},getContext:()=>ctx};
}
test("manual UI is unavailable until a successful scoped read; no write on loading, locked or offline",async()=>{
 const f=fixture(),c=f.controller;await c.submit();assert.equal(f.requests.length,0);
 const p=c.poll();assert.equal(f.view().visible,false);f.resolve(0,null,Error("missing RPC"));await p;
 assert.equal(f.view().visible,false);await c.submit();assert.equal(f.requests.length,1);
 f.advance(15000);const q=c.poll();f.resolve(1,null);await q;
 assert.equal(f.view().visible,true);assert.equal(f.view().disabled,false);
 f.context({...f.getContext(),ready:false});c.render();assert.equal(f.view().disabled,true);
 await c.submit();assert.equal(f.requests.length,2);
 f.context(null);c.render();assert.equal(f.view().visible,false);
});
test("manual request uses the exact scope, single-flight write and separate status lifecycle",async()=>{
 const f=fixture(),c=f.controller;await f.init();
 const p=c.submit();assert.equal(f.view().disabled,true);await c.submit();assert.equal(f.requests.length,2);
 assert.equal(f.requests[1].name,"cwl_request_strategic_recompute");
 assert.equal(JSON.stringify(f.requests[1].args),JSON.stringify({p_clan:"A",p_revision:4,p_cycle:"C"}));
 f.resolve(1,f.receipt("queued"));await p;assert.equal(f.view().disabled,true);assert.match(f.view().message,/angefordert/);
 assert.equal(f.requests[2].name,"cwl_read_strategic_request");f.resolve(2,f.receipt("running"));await f.settle();
 assert.match(f.view().message,/Server berechnet/);assert.equal(f.refreshes(),0);
 await c.submit();assert.equal(f.requests.length,3);
 f.advance(5000);const q=c.poll();f.resolve(3,f.receipt("published"));await q;await f.settle();
 assert.equal(f.view().disabled,false);assert.equal(f.refreshes(),1);
 f.advance(15000);const repeat=c.poll();f.resolve(4,f.receipt("published"));await repeat;await f.settle();
 assert.equal(f.refreshes(),1,"same receipt must not trigger repeated refreshes");
});
test("late old clan read or write cannot update the new clan status",async()=>{
 const f=fixture(),c=f.controller;await f.init();
 const p=c.submit();f.context({key:"B/9",clan:"B",revision:9,cycle:"D",ready:true,online:true});
 const q=c.poll();assert.equal(f.requests[2].args.p_clan,"B");
 f.resolve(1,f.receipt("published"));await p;assert.equal(f.refreshes(),0);assert.equal(f.view().visible,false);
 f.resolve(2,null);await q;assert.equal(f.view().visible,true);assert.equal(f.view().disabled,false);
 f.advance(15000);const old=c.poll();c.reset();f.context(null);f.resolve(3,f.receipt("queued"));await old;
 assert.equal(f.view().visible,false);assert.equal(f.refreshes(),0);
});
test("a delayed status read cannot overwrite a newly accepted request",async()=>{
 const f=fixture(),c=f.controller;await f.init();f.advance(15000);
 const old=c.poll(),p=c.submit();assert.equal(f.requests.length,3);
 f.resolve(1,null);await old;assert.match(f.view().message,/angefordert/);
 f.resolve(2,f.receipt("queued"));await p;
 f.resolve(3,f.receipt("queued"));await f.settle();assert.equal(f.view().disabled,true);
});
test("no additional solver request during status errors; unchanged does not refresh assignment",async()=>{
 const f=fixture(),c=f.controller;await f.init();const p=c.submit();
 f.resolve(1,f.receipt("running"));await p;f.resolve(2,null,Error("network"));await f.settle();
 assert.equal(f.view().disabled,true);assert.match(f.view().message,/Letzter bekannter Stand/);
 await c.submit();assert.equal(f.requests.length,3);
 f.advance(5000);const q=c.poll();f.resolve(3,f.receipt("unchanged"));await q;
 assert.match(f.view().message,/unverändert/);assert.equal(f.refreshes(),0);assert.equal(f.view().disabled,false);
});
test("manual controls are distinct from the normal read refresh and remain hidden by default",()=>{
 assert.match(html,/id="strategicManualRecompute"[^>]*hidden/);
 assert.match(html,/id="strategicManualButton">Neu berechnen/);
 assert.match(html,/id="strategicManualStatus" role="status" aria-live="polite"/);
 assert.match(html,/id="strategicAssignmentRefresh"/);
 assert.match(sync,/button\.onclick=\(\)=>void manualRecompute\.submit\(\)/);
 assert.match(sync,/manualRecompute\.reset\(\)/);
 assert.match(sync,/manualRecompute\.poll\(\)/);
 assert.match(sync,/role==="editor"&&planIsLocked\(\)/);
});
