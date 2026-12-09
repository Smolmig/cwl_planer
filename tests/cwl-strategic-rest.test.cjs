"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{planCwl}=require("../cwl-planning-core.js");
const {pathToFileURL}=require("node:url"),path=require("node:path"),load=p=>import(pathToFileURL(path.resolve(__dirname,"..",p)).href);
const abc="0289PYLQGRJCUV",tag=i=>"#P"+abc[Math.floor(i/13)%13]+abc[i%13],now=Date.UTC(2026,10,26);
function fixture(){
 const members=Array.from({length:18},(_,i)=>({id:"p"+i,name:"P"+i,playerTag:tag(i+10),townHall:19,participating:true,statuses:Array(5).fill("auto")}));
 members[0].fixed=true;members[1].statuses[2]="out";members[2].targetDays=3;
 const currentPlan=planCwl({members,slots:15,days:5}).dayPlans,registered={verified:true,season:"2026-11",clanTag:tag(0),observedAt:now,tags:members.map(m=>m.playerTag)};
 const group={season:registered.season,selectedClanTag:tag(0),observedAt:now,wars:[],upcoming:[{day:1,teamSize:15,status:"confirmed_preparation_roster",opponentTag:tag(1),roster:Array.from({length:15},(_,i)=>({tag:tag(50+i),townHall:19})),ownRoster:[]}],ownMedals:{complete:false,stars:[]}};
 const evidence={profiles:members.map((m,i)=>({id:m.id,n:15,score:i===0?1.6:2.8,contexts:[{kind:"cwl",attackerTh:19,defenderTh:19,n:15,smoothedStars:i===0?1.6:2.8}]}))};
 return {members,currentPlan,registered,group,evidence,manualLocks:[],slots:15,days:5,planStandard:planCwl};
}
test("global rest plan supports all three modes and future unknown pairings without mutating hard rules",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture(),before=JSON.stringify(s);
 for(const mode of ["performance","balanced","development"]){
  const p=planStrategicRest({...s,mode});assert.ok(p.ok,p.reason);assert.deepEqual(p.provisionalDays,[2,3,4,5]);assert.deepEqual(p.confirmedDays,[1]);
  assert.ok(p.plan.every(d=>d.lineup.length===15&&new Set(d.lineup).size===15&&d.lineup.includes("p0")));assert.ok(!p.plan[2].lineup.includes("p1"));
  assert.equal(p.plan.filter(d=>d.lineup.includes("p2")).length,3);
  assert.ok(s.members.every(m=>p.plan.some(d=>d.lineup.includes(m.id))));
  if(mode==="performance")assert.ok(p.warnings.some(w=>w.id==="p0"));
 }
 assert.equal(JSON.stringify(s),before);
});
test("started and locked days unchanged, missing earlier round frozen, unregistered player excluded from future",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture();
 s.group.wars=[{day:1,state:"inWar",teamSize:15,ownRoster:s.currentPlan[0].lineup.map(id=>({tag:s.members.find(m=>m.id===id).playerTag}))}];
 s.group.upcoming[0].day=3;s.manualLocks=[{day:4,lineup:s.currentPlan[3].lineup}];s.registered.tags=s.registered.tags.filter(t=>t!==s.members[17].playerTag);
 const p=planStrategicRest({...s,mode:"balanced"});assert.ok(p.ok,p.reason);
 assert.deepEqual(p.heldDays,[2]);assert.deepEqual(p.provisionalDays,[5]);
 for(const d of [1,2,4])assert.deepEqual(p.plan[d-1].lineup,s.currentPlan[d-1].lineup);
 for(const d of [3,5])assert.ok(!p.plan[d-1].lineup.includes("p17"));
});
test("group strength uses registered RH distribution and shrunk rates, not total stars; no member identities exposed",async()=>{
 const {summarizeGroupStrength}=await load("supabase/functions/coc-cwl-status/strategic-group-strength.mjs");
 const clans=[0,1,2].map(i=>({tag:tag(i),name:"Clan "+i,members:Array.from({length:15},(_,j)=>({tag:tag(10+i*15+j),townhallLevel:i===2?18:19,name:"PRIVATE"}))}));
 const profiles=[{clanTag:tag(0),playerTag:tag(10),attack:{byTownHall:[{relation:"same",n:3,averageStars:3}]}},{clanTag:tag(1),playerTag:tag(25),attack:{byTownHall:[{relation:"same",n:15,averageStars:2}]}}];
 const rows=summarizeGroupStrength({clans,analyzed:{profiles},teamSize:15,own:tag(0)});
 assert.equal(rows[0].clanTag,tag(0));assert.equal(rows[1].attack.n,15);assert.equal(rows[2].meanTopRh,18);assert.equal(rows[0].topRhs[19],15);
 assert.ok(!JSON.stringify(rows).includes("PRIVATE")&&!JSON.stringify(rows).includes("playerTag"));
 assert.ok(rows[0].attack.adjusted<3);
});

test("stability costs suppress tiny differences without freezing material improvements",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture(),stableDays=[1,2,3,4,5];
 // Isolate the objective from the optimizer for a deterministic cost check.
 let objective;
 const planStandard=args=>{if(args.strategicObjective)objective=args.strategicObjective;return planCwl(args)};
 planStrategicRest({...s,mode:"balanced",planStandard,stableDays:[]});const baseline=objective;
 planStrategicRest({...s,mode:"balanced",planStandard,stableDays});const stable=objective;
 for(const row of stable.dayCosts){
  const original=baseline.dayCosts.find(r=>r.id===row.id);
  for(let i=0;i<5;i++)assert.equal(row.costs[i]-original.costs[i],s.currentPlan[i].lineup.includes(row.id)?0:i===0?40:16);
 }
 const changed=s.members.find(m=>!m.fixed&&s.currentPlan[0].lineup.includes(m.id)&&m.targetDays==null&&m.statuses[0]==="auto");
 changed.statuses[0]="out";
 const result=planStrategicRest({...s,mode:"balanced",stableDays});assert.ok(result.ok,result.reason);assert.ok(!result.plan[0].lineup.includes(changed.id));
});

test("prior-RH general form influences lineup only; unknown uses comparable median and no false matchup warning",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture();
 const old=s.evidence.profiles[3],unknown=s.evidence.profiles[4];old.n=7;old.score=2.7;old.previousRhN=7;old.contexts=[];
 unknown.n=0;unknown.score=null;unknown.contexts=[];
 let obj;const result=planStrategicRest({...s,mode:"performance",planStandard:a=>{if(a.strategicObjective)obj=a.strategicObjective;return planCwl(a)}});
 assert.ok(result.ok);assert.ok(result.plan.every(d=>d.lineup.length===15));
 const cost=id=>obj.dayCosts.find(m=>m.id===id).costs[0]-(s.currentPlan[0].lineup.includes(id)?0:8);
 assert.equal(cost("p3"),54);assert.equal(cost("p4"),36);
 assert.ok(!result.warnings.some(w=>w.id==="p3"||w.alternative==="p3"||w.id==="p4"||w.alternative==="p4"));
});

test("confirmed opponent uses current matchup instead of older-RH general form",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture(),p=s.evidence.profiles[3];
 Object.assign(p,{n:20,score:2.8,previousRhN:12,contexts:[{kind:"cwl",attackerTh:19,defenderTh:19,n:8,smoothedStars:1.9}]});
 let objective;
 const plan=planStrategicRest({...s,mode:"performance",planStandard:a=>{if(a.strategicObjective)objective=a.strategicObjective;return planCwl(a)}});
 assert.ok(plan.ok);
 const row=objective.dayCosts.find(m=>m.id==="p3");
 const cost=i=>row.costs[i]-(s.currentPlan[i].lineup.includes("p3")?0:8);
 assert.equal(cost(0),198);assert.equal(cost(1),36);
});

test("daily assignment applies mode-specific reliability costs, leaves unknown neutral and honors hard rules",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture();
 s.evidence.profiles[3].reliability={performed:4,missed:4,verifiedSlots:8};
 s.evidence.profiles[4].reliability={performed:12,missed:0,verifiedSlots:12};
 s.evidence.profiles[0].reliability={performed:0,missed:8,verifiedSlots:8};
 s.manualLocks=[{day:5,lineup:s.currentPlan[4].lineup}];
 const differences=[];
 for(const mode of ["performance","balanced","development"]){
  let obj;
  const result=planStrategicRest({...s,mode,planStandard:a=>{if(a.strategicObjective)obj=a.strategicObjective;return planCwl(a)}});
  assert.ok(result.ok,result.reason);
  const cost=id=>obj.dayCosts.find(m=>m.id===id).costs[0]-(s.currentPlan[0].lineup.includes(id)?0:8);
  assert.equal(cost("p4"),cost("p5"));
  differences.push(cost("p3")-cost("p4"));
  assert.deepEqual(result.plan[4].lineup,s.currentPlan[4].lineup);
  assert.ok(result.plan.every(d=>d.lineup.includes("p0")&&d.lineup.length===15));
  assert.ok(!result.plan[2].lineup.includes("p1"));
  assert.equal(result.plan.filter(d=>d.lineup.includes("p2")).length,3);
  assert.ok(s.members.every(m=>result.plan.some(d=>d.lineup.includes(m.id))));
 }
 assert.deepEqual(differences,[54,39,24]);
});

test("medal weighting uses verified progress and future manual locks consume rather than extend opportunity",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture();
 const m=s.members.find(m=>!m.fixed&&m.targetDays==null&&s.currentPlan[4].lineup.includes(m.id));
 s.manualLocks=[s.currentPlan[4]];
 const costs=(stars,progressComplete)=>{
  let obj;
  const p=planStrategicRest({...s,group:{...s.group,ownMedals:{complete:false,progressComplete,stars:[{playerTag:m.playerTag,stars}]}},mode:"balanced",planStandard:a=>{if(a.strategicObjective)obj=a.strategicObjective;return planCwl(a)}});
  assert.ok(p.ok,p.reason);assert.deepEqual(p.plan[4].lineup,s.currentPlan[4].lineup);
  return obj.countCosts.find(x=>x.id===m.id).costs;
 };
 const unknown=costs(0,false),zero=costs(0,true),six=costs(6,true),achieved=costs(8,true);
 assert.equal(zero[2],unknown[2]);assert.equal(zero[3]-unknown[3],110);
 assert.equal(six[1]-unknown[1],110);assert.equal(achieved[1]-unknown[1],110);
 assert.ok(zero.every((n,i)=>i===0||n>=zero[i-1]));
});
test("verified open live attack reduces remaining medal need exactly once",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs"),s=fixture();
 const m=s.members.find(m=>!m.fixed&&m.targetDays==null&&s.currentPlan[0].lineup.includes(m.id));
 s.group.wars=[{day:1,warTag:tag(101),state:"inWar",teamSize:15,ownRoster:s.currentPlan[0].lineup.map(id=>({tag:s.members.find(m=>m.id===id).playerTag}))}];
 s.group.upcoming[0].day=2;
 s.group.ownMedals={complete:false,progressComplete:true,stars:[{playerTag:m.playerTag,stars:5}]};
 const run=liveTargets=>{
  let obj;
  const p=planStrategicRest({...s,group:{...s.group,liveTargets},mode:"balanced",planStandard:a=>{if(a.strategicObjective)obj=a.strategicObjective;return planCwl(a)}});
  assert.ok(p.ok,p.reason);return obj.countCosts.find(x=>x.id===m.id).costs;
 };
 const live={day:1,warTag:tag(101),observedAt:now,attackers:[{tag:m.playerTag}]};
 const no=run([]),one=run([live]),dup=run([live,live]),stale=run([{...live,observedAt:now-1}]);
 assert.equal(one[1]-no[1],110);assert.deepEqual(dup,one);assert.deepEqual(stale,no);
});

test("real global solver distinguishes all three modes in 15- and 30-player CWL",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs");
 for(const {slots,strong,weak,days} of [{slots:15,strong:12,weak:15,days:7},{slots:30,strong:25,weak:8,days:7}]){
  const members=Array.from({length:strong+weak},(_,i)=>({id:"m"+i,name:"M"+i,playerTag:tag(i+10),townHall:19,participating:true,statuses:Array(days).fill("auto")}));
  const currentPlan=planCwl({members,slots,days}).dayPlans;
  const registered={verified:true,season:"2026-11",clanTag:tag(0),observedAt:now,tags:members.map(m=>m.playerTag)};
  const group={season:registered.season,selectedClanTag:registered.clanTag,observedAt:now,wars:[],upcoming:[{day:1,teamSize:slots,status:"confirmed_preparation_roster",opponentTag:tag(1),roster:Array.from({length:slots},(_,i)=>({tag:tag(60+i),townHall:19}))}],ownMedals:{progressComplete:true,stars:[]}};
  const evidence={profiles:members.map((m,i)=>({id:m.id,n:15,score:i<strong?2.9:1.8,contexts:[{kind:"cwl",attackerTh:19,defenderTh:19,n:15,smoothedStars:i<strong?2.9:1.8}]}))};
  const args={members,currentPlan,registered,group,evidence,manualLocks:[],slots,days,planStandard:planCwl},snapshot=JSON.stringify(args);
  const runs=["performance","balanced","development"].map(mode=>{
   const result=planStrategicRest({...args,mode});
   assert.ok(result.ok,result.reason);assert.equal(result.fallback,null);
   assert.ok(result.plan.every(d=>d.lineup.length===slots&&new Set(d.lineup).size===slots));
   const counts=members.map(m=>result.plan.filter(d=>d.lineup.includes(m.id)).length);
   assert.ok(counts.every(n=>n>=1));assert.equal(counts.reduce((a,b)=>a+b,0),slots*days);
   assert.deepEqual(result,planStrategicRest({...args,mode}));
   return {weakSlots:counts.slice(strong).reduce((a,b)=>a+b,0),strongSlots:counts.slice(0,strong).reduce((a,b)=>a+b,0),spread:Math.max(...counts)-Math.min(...counts)};
  });
  assert.ok(runs[0].weakSlots<runs[1].weakSlots&&runs[1].weakSlots<runs[2].weakSlots,JSON.stringify({slots,runs}));
  assert.ok(runs[0].strongSlots>runs[1].strongSlots&&runs[1].strongSlots>runs[2].strongSlots);
  assert.ok(runs[0].spread>=runs[1].spread&&runs[1].spread>=runs[2].spread);
  assert.equal(JSON.stringify(args),snapshot);
  console.log("mode comparison",JSON.stringify({slots,days,strong,weak,runs}));
 }
});

test("optional decision trace cannot alter solver objectives, results or fallback on malformed diagnostic data",async()=>{
 const {planStrategicRest}=await load("cwl-strategic-rest.mjs");
 for(const mode of ["performance","balanced","development"]){
  const s=fixture(),objectives=[];
  const args={...s,mode,planStandard:a=>{if(a.strategicObjective)objectives.push(structuredClone(a.strategicObjective));return planCwl(a)}};
  const baseline=planStrategicRest(args),explained=planStrategicRest({...args,explain:true});
  assert.ok(baseline.ok,baseline.reason);assert.ok(explained.decisionDetails);
  const {decisionDetails,...rest}=explained;assert.deepEqual(rest,baseline);
  s.evidence.profiles[0].diagnosticCwlAttacks={invalid:true};
  const invalid=planStrategicRest({...args,explain:true});
  assert.deepEqual(invalid,baseline);
  assert.deepEqual(objectives[0],objectives[1]);assert.deepEqual(objectives[0],objectives[2]);
 }
});
