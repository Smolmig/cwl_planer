"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.resolve(__dirname,"../cwl-stats.mjs"),"utf8");
const a=source.indexOf("      let cancelled=false;",source.indexOf("async function load(force=false)")),b=source.indexOf("      // Collapse only verified",a);
assert.ok(a>=0&&b>a);
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const requests=[],notices=[];let current="A";
 const context=vm.createContext({epoch:1,version:1,id:"A",context:()=>({clanId:current}),progress:s=>notices.push(s),sb:{from(table){
  const q={select:()=>q,eq:(key,id)=>{assert.equal(key,"clan_id");assert.equal(id,"A");return q},order:()=>q,range:(from,to)=>read(from,to),limit:n=>read(0,n-1)};
  function read(from,to){const d=deferred();requests.push({table,from,to,...d});return d.promise}return q;
 }}});
 const run=()=>vm.runInContext("(async()=>{"+source.slice(a,b)+"return {ww,collected,missedRows,latestHealth};})()",context);
 return {requests,notices,run,switchClan:()=>{current="B"},find:(table,from=0)=>requests.find(r=>r.table===table&&r.from===from)};
}
const result=data=>({data,error:null});
test("history overlaps independent table streams but keeps each page ordered and waits for all",async()=>{
 const f=fixture(),p=f.run();
 assert.deepEqual(f.requests.map(r=>r.table),["cwl_stat_wars","cwl_stat_attacks","cwl_stat_missed","cwl_stat_collector_status"]);
 let finished=false;void p.then(()=>finished=true);
 f.find("cwl_stat_wars").resolve(result(Array.from({length:500},(_,i)=>({id:i}))));
 await tick();assert.ok(f.find("cwl_stat_wars",500));assert.equal(f.requests.length,5);
 f.find("cwl_stat_wars",500).resolve(result([{id:500}]));
 f.find("cwl_stat_missed").resolve(result([{id:"miss"}]));f.find("cwl_stat_collector_status").resolve(result([{ok:true}]));
 await tick();assert.equal(finished,false);
 f.find("cwl_stat_attacks").resolve(result([{id:"hit"}]));
 const data=await p;assert.equal(data.ww.length,501);assert.equal(data.collected[0].id,"hit");assert.equal(data.missedRows[0].id,"miss");assert.equal(data.latestHealth.ok,true);
});
test("failed or switched-scope history never publishes partial results or requests subsequent pages",async()=>{
 const f=fixture(),p=f.run();f.find("cwl_stat_attacks").resolve({error:Error("network")});await assert.rejects(p,/network/);
 f.find("cwl_stat_wars").resolve(result(Array(500).fill({})));f.find("cwl_stat_missed").resolve(result(Array(800).fill({})));f.find("cwl_stat_collector_status").resolve(result([]));await tick();
 assert.equal(f.requests.length,4);assert.equal(f.notices.length,0);
 const g=fixture(),q=g.run();g.switchClan();
 g.find("cwl_stat_wars").resolve(result(Array(500).fill({})));g.find("cwl_stat_attacks").resolve(result(Array(800).fill({})));g.find("cwl_stat_missed").resolve(result([]));g.find("cwl_stat_collector_status").resolve(result([]));
 assert.equal(await q,undefined);assert.equal(g.requests.length,4);assert.equal(g.notices.length,0);
});
