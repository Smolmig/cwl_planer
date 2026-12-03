"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","cloud-sync.mjs"),"utf8");
const start=source.indexOf("async function loadCloudProfile(automatic=false){");
const end=source.indexOf("async function ensureSaved(){",start);
const helpers=source.slice(start,end);
assert.ok(start>0&&end>start);
const clone=x=>JSON.parse(JSON.stringify(x));
function simulatedCloud(){
 const db={revision:4,profile:{id:"shared-clan",name:"Demo",
  members:[{id:"member1",name:"Clash Player",townHall:18,note:"Original",playerTag:"#AAA"}],
  config:{slots:15,days:7}}};
 const events=[];
 function client(role="owner"){
  let profile=clone(db.profile);
  const ctx={
   clanId:"clan-1",clans:[],role,revision:4,accountEpoch:1,user:{id:"actor"},editingDialog:()=>false,pollPendingAutomaticAssignment:()=>{},changedSerial:null,lastSerial:JSON.stringify(profile),
   saving:false,blocked:false,hydrating:false,remotePending:false,debounce:null,rawSavedProfile:null,
   cloud:{active:true},navigator:{onLine:true},
   planIsLocked:()=>false,renderPlanReview:()=>{},
   status:()=>{},text:()=>{},showChangeToast:message=>events.push(message),error:e=>events.push(String(e.message)),audit:async()=>{},
   clearTimeout:()=>{},setTimeout:()=>{},
   storage:{
    getProfile:()=>profile,
    switchToCloud:p=>{profile=clone(p)},
    confirmAction:async()=>true,
    blank:()=>({members:[]})
   },
   sb:{from:name=>{
    assert.equal(name,"cwl_cloud_profiles");
    return {
     select:()=>({eq:()=>({maybeSingle:async()=>({data:{profile_json:clone(db.profile),revision:db.revision},error:null})})}),
     update:({profile_json})=>{
      let requestedRevision=null;
      const chain={
       eq:(k,v)=>{if(k==="revision")requestedRevision=v;return chain},
       select:async()=>{if(requestedRevision!==db.revision)return{data:[],error:null};
        db.profile=clone(profile_json);db.revision++;
        return{data:[{revision:db.revision}],error:null}}
      };
      return chain;
     }
    }
   }}
  };
  const functions=vm.runInNewContext(helpers+"\n({writeCloud,loadCloudProfile})",ctx);
  return {ctx,functions,get profile(){return profile},
   edit(fn){fn(profile);ctx.changedSerial=JSON.stringify(profile)},
   async publish(){await functions.writeCloud()},
   async reload(){await functions.loadCloudProfile(false)}};
 }
 return {db,client,events};
}
test("two devices: stale profile revision cannot override emergency edit or noteboard",async()=>{
 const s=simulatedCloud(),a=s.client(),b=s.client();
 a.edit(p=>{p.cocManualEmergency={pending:true,since:42};p.members[0].note="Notfall A"});
 b.edit(p=>{p.members[0].name="Späteres Gerät B"});
 await a.publish();
 assert.equal(s.db.revision,5);
 assert.equal(s.db.profile.cocManualEmergency.pending,true);
 await b.publish();
 assert.equal(b.ctx.blocked,true);
 assert.equal(s.db.revision,5);
 assert.equal(s.db.profile.members[0].name,"Clash Player");
 assert.equal(s.db.profile.members[0].note,"Notfall A");
 assert.ok(s.events.some(e=>e.includes("nicht sicher automatisch übernommen")));
 await b.reload();
 assert.equal(b.ctx.blocked,false);
 assert.equal(b.ctx.revision,5);
 assert.equal(b.profile.cocManualEmergency.pending,true);
 assert.equal(b.profile.members[0].note,"Notfall A");
});
test("an observer cannot overwrite the shared Cloud profile even with local changes",async()=>{
 const s=simulatedCloud(),observer=s.client("viewer");
 observer.edit(p=>{p.members[0].townHall=20});
 await observer.publish();
 assert.equal(s.db.profile.members[0].townHall,18);
 assert.equal(s.db.revision,4);
});
test("Cloud emergency status is read from the synchronized profile, not local browser storage",async()=>{
 const s=simulatedCloud(),a=s.client(),b=s.client();
 a.edit(p=>{p.cocManualEmergency={pending:true,since:42}});
 await a.publish();await b.reload();
 const begin=source.indexOf("function manualRosterPending(){");
 const stop=source.indexOf("function refreshRosterEmergencyUI()",begin);
 assert.ok(begin>0&&stop>begin);
 const pending=vm.runInNewContext(source.slice(begin,stop)+"\nmanualRosterPending",{
  storage:{getProfile:()=>b.profile}
 });
 assert.equal(pending(),true);
 b.profile.cocManualEmergency.pending=false;
 assert.equal(pending(),false);
});

test("routine remote hydration cannot overwrite a draft started during the read",async()=>{
 const s=simulatedCloud(),b=s.client(),ctx=b.ctx;
 let resolve;const read=new Promise(r=>resolve=r);
 ctx.sb.from=()=>({select:()=>({eq:()=>({maybeSingle:()=>read})})});
 const hydration=b.functions.loadCloudProfile("background");
 b.edit(p=>p.members[0].note="Noch nicht gespeichert");
 const local=ctx.changedSerial;
 resolve({data:{profile_json:{...s.db.profile,name:"Server"},revision:5},error:null});
 assert.equal(await hydration,false);
 assert.equal(ctx.revision,4);assert.equal(ctx.changedSerial,local);
 assert.equal(b.profile.members[0].note,"Noch nicht gespeichert");
});
test("late read from an old account cannot hydrate the same clan under a different login",async()=>{
 const s=simulatedCloud(),b=s.client(),ctx=b.ctx;
 let resolve;ctx.sb.from=()=>({select:()=>({eq:()=>({maybeSingle:()=>new Promise(r=>resolve=r)})})});
 const hydration=b.functions.loadCloudProfile("background");
 ctx.accountEpoch=2;ctx.user={id:"different"};
 resolve({data:{profile_json:{...s.db.profile,name:"Wrong account"},revision:5},error:null});
 assert.equal(await hydration,false);assert.equal(ctx.revision,4);assert.equal(b.profile.name,"Demo");
});
test("routine updates do not open a popup; conflicts query their actual revision range",()=>{
 const remote=source.slice(source.indexOf("async function checkRemoteChanges("),source.indexOf("async function loadCloudProfile("));
 assert.match(remote,/if\(saving\)return/);
 assert.match(remote,/if\(isConflict&&remoteRev>lastNotifiedRevision\)/);
 assert.match(remote,/true,localRev,remoteRev\)/);
 assert.match(remote,/loadCloudProfile\("background"\)/);
 assert.match(remote,/hideChangeToast\(\);/);
 const details=source.slice(source.indexOf("async function showRemoteChangeDetails("),source.indexOf("function formatChangeSummary("));
 assert.match(details,/\.gt\("revision",scope.from\)/);assert.match(details,/\.lte\("revision",scope.to\)/);
 assert.match(details,/scope.epoch!==accountEpoch\|\|changeToastScope!==scope/);
});
