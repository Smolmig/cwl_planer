"use strict";
// cwl-plan-rules.js is the ONE implementation of the plan lock rules. It is characterised against the ORIGINAL inline
// functions of cloud-app.html (extracted from the real source text, v1.74.0), so a drift on either side turns this red.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"tests","fixtures","legacy-cloud-app-rules-v1.74.0.js"),"utf8").replaceAll("3★-Quote","Hitrate"); // einzige bewusste Abweichung vom Original: Bezeichnung laut Oliver, 24.12.2026
const R=require(path.join(root,"cwl-plan-rules.js"));

function extract(name){
  const start=html.search(new RegExp("^function "+name+"\\(","m"));
  assert.ok(start>=0,"legacy function "+name+" not found in the frozen v1.74.0 fixture");
  let i=html.indexOf("{",start),depth=0;
  for(let j=i;j<html.length;j++){const c=html[j];if(c==="{")depth++;else if(c==="}"&&--depth===0)return html.slice(start,j+1)}
  throw new Error("unbalanced "+name);
}
const NAMES=["normalizePlayerTag","memberById","playerSnapshot","normalizeSnapshot","normalizeSnapshots","lineupPlayer","allKnownMembers","playedCount","playedPrefixLength","lastUnlockableDay","usedInLockedDay","confirmedCwlPlanningLocks"];
function legacy(state,{cloud=null,now=new Date("2026-12-18T10:00:00Z")}={}){
  const strength=html.match(/^const STRENGTH_LABELS=\{[^}]*\};/m)[0];
  const FakeDate=class extends Date{constructor(...a){super(...(a.length?a:[now.getTime()]))}};
  const src=strength+"\n"+NAMES.map(extract).join("\n")+"\nreturn {"+NAMES.join(",")+"}";
  return new Function("state","window","Date",src)(state,{CWLCloud:cloud},FakeDate);
}
const mem=(id,o={})=>({id,name:"Spieler "+id,playerTag:"#T"+id,townHall:15,threeStar:"medium",fixed:false,...o});
const profile=(over={})=>({members:[mem("a"),mem("b"),mem("c")],archivedMembers:[mem("g",{name:"Ausgetreten"})],locks:[],config:{slots:2,days:7},...over});

test("legacy source still defines every extracted function (guards the parity test itself)",()=>{
  for(const n of NAMES)assert.ok(extract(n).length>20);
  assert.match(html,/const STRENGTH_LABELS=\{[^}]*verylow/,"strength set includes verylow");
  assert.deepEqual([...R.STRENGTH_KEYS].sort(),Object.keys(eval("("+html.match(/^const STRENGTH_LABELS=(\{[^}]*\});/m)[1]+")")).sort());
});

test("snapshots: playerSnapshot / normalizeSnapshot(s) equal the legacy results, incl. out-of-range RH and unknown strength values",()=>{
  const p=profile(),L=legacy(p);
  for(const m of [mem("a"),mem("b",{playerTag:undefined,fixed:1}),mem("c",{townHall:null,threeStar:"unknown",extra:1})])
    assert.deepEqual(R.playerSnapshot(m),L.playerSnapshot(m));
  const samples=[null,"x",{},{id:7,name:"",playerTag:" t1 ",townHall:2,threeStar:"verylow"},{id:"z",name:"N",playerTag:"#AB",townHall:21,threeStar:"bogus",fixed:1},{id:"y",townHall:"17",threeStar:"high"},{id:"x",townHall:3},{id:"w",townHall:20}];
  for(const s of samples)assert.deepEqual(R.normalizeSnapshot(s),L.normalizeSnapshot(s),JSON.stringify(s));
  assert.deepEqual(R.normalizeSnapshots({a:samples[3],b:null,c:samples[4]}),L.normalizeSnapshots({a:samples[3],b:null,c:samples[4]}));
  assert.deepEqual(R.normalizePlayerTag(" #ab 12 "),L.normalizePlayerTag(" #ab 12 "));
});

test("played days: prefix, last unlockable day, used-in-locked-day and counts equal the legacy results for many lock layouts",()=>{
  const L1={locked:true,lineup:["a","b"]},L0={locked:false,lineup:[]};
  const layouts=[[],[L1],[L1,L1],[L1,L1,L0],[L1,L0,L1],[L0,L1],[L1,L1,L1,L1,L1,L1,L1],[L1,{locked:true,lineup:["c","a"]},L0,L1]];
  for(const locks of layouts)for(const days of [3,7]){
    const p=profile({locks,config:{slots:2,days}}),L=legacy(p);
    assert.equal(R.playedCount(p),L.playedCount(),"count "+JSON.stringify(locks));
    assert.equal(R.playedPrefixLength(p),L.playedPrefixLength(),"prefix "+JSON.stringify(locks));
    assert.equal(R.lastUnlockableDay(p),L.lastUnlockableDay(),"last "+JSON.stringify(locks));
    for(const id of ["a","b","c","g","zz"])assert.equal(R.usedInLockedDay(p,id),L.usedInLockedDay(id),"used "+id);
  }
});

test("lineupPlayer: frozen snapshot over the current member, archived members still resolve, unlocked days show the current member",()=>{
  const snap=R.playerSnapshot(mem("a",{name:"Alt",townHall:14}));
  const p=profile({members:[mem("a",{name:"Neu",townHall:16}),mem("b")],locks:[{locked:true,lineup:["a","g"],snapshots:{a:snap}},{locked:false,lineup:[],snapshots:{a:snap}}]}),L=legacy(p);
  for(const [id,day] of [["a",0],["a",1],["b",0],["g",0],["g",1],["nope",0],["a",5]])assert.deepEqual(R.lineupPlayer(p,id,day)??null,L.lineupPlayer(id,day)??null,`${id}@${day}`);
  assert.equal(R.lineupPlayer(p,"a",0).name,"Alt");assert.equal(R.lineupPlayer(p,"a",1).name,"Neu");assert.equal(R.lineupPlayer(p,"g",0).name,"Ausgetreten");
});

test("API-confirmed planning locks equal the legacy result (running/finished war, size, season window, unknown players, duplicates)",()=>{
  const cloud={active:true,hasApiClan:()=>true};
  const roster=(ids)=>({available:true,state:"inWar",teamSize:2,clan:{members:ids.map(i=>({tag:i}))}});
  const base=()=>profile({config:{slots:2,days:7},members:[mem("a"),mem("b"),mem("c")]});
  const cases=[
    ["fixed day 0 + 1 unknown tag",{season:"2026-12",rounds:[roster(["#Ta","#Tb"]),roster(["#Ta","#Tzz"]),{available:false},{available:true,state:"preparation",teamSize:2,clan:{members:[{tag:"#Ta"},{tag:"#Tb"}]}}]}],
    ["wrong team size",{season:"2026-12",rounds:[{...roster(["#Ta","#Tb"]),teamSize:3}]}],
    ["duplicate players",{season:"2026-12",rounds:[roster(["#Ta","#ta"])]}],
    ["warEnded",{season:"2026-12",rounds:[{...roster(["#Tb","#Tc"]),state:"warEnded"}]}],
    ["previous month still counts",{season:"2026-11",rounds:[roster(["#Ta","#Tb"])]}],
    ["two months old is ignored",{season:"2026-10",rounds:[roster(["#Ta","#Tb"])]}],
    ["future season is ignored",{season:"2027-02",rounds:[roster(["#Ta","#Tb"])]}],
    ["bad season",{season:"x",rounds:[roster(["#Ta","#Tb"])]}],
    ["archived member in roster",{season:"2026-12",rounds:[roster(["#Ta","#Tg"])]}],
  ];
  for(const [name,live] of cases){
    const p=base();p.cwlLive=live;const L=legacy(p,{cloud});
    assert.deepEqual(R.confirmedPlanningLocks(p,{cloudActive:true,hasApiClan:true,now:new Date("2026-12-18T10:00:00Z")}),L.confirmedCwlPlanningLocks(),name);
  }
  // already played day wins over the API roster; not cloud / not API clan / ignored season => plain locks
  const p=base();p.locks=[{locked:true,lineup:["b","c"],snapshots:{}}];p.cwlLive={season:"2026-12",rounds:[roster(["#Ta","#Tb"])]};
  assert.deepEqual(R.confirmedPlanningLocks(p,{cloudActive:true,hasApiClan:true,now:new Date("2026-12-18T10:00:00Z")}),legacy(p,{cloud}).confirmedCwlPlanningLocks());
  assert.deepEqual(R.confirmedPlanningLocks(p,{cloudActive:false,hasApiClan:true}),p.locks);
  assert.deepEqual(R.confirmedPlanningLocks(p,{cloudActive:true,hasApiClan:false}),p.locks);
  p.cwlLiveIgnoredSeason="2026-12";assert.deepEqual(R.confirmedPlanningLocks(p,{cloudActive:true,hasApiClan:true,now:new Date("2026-12-18T10:00:00Z")}),p.locks);
});

test("confirm/unlock decisions follow the day-card and dialog rules with independent expected values",()=>{
  const L1=l=>({locked:true,lineup:l,snapshots:{}});
  const p=profile({locks:[L1(["a","b"]),L1(["b","c"])]}); // days 0,1 played; next playable = 2
  const ok=(r,extra={})=>assert.deepEqual(r,{ok:true,...extra});
  ok(R.canConfirmDay(p,2),{edit:false});
  ok(R.canConfirmDay(p,0),{edit:true});          // played days may be edited ("Gespielte Aufstellung ändern")
  ok(R.canConfirmDay(p,1),{edit:true});
  assert.equal(R.canConfirmDay(p,3).reason,"previous_days_first");
  assert.equal(R.canConfirmDay(p,7).reason,"invalid_day");assert.equal(R.canConfirmDay(p,-1).reason,"invalid_day");assert.equal(R.canConfirmDay(p,1.5).reason,"invalid_day");
  assert.equal(R.canConfirmDay(p,2,{completionBlocked:true}).reason,"war_not_finished","running API war cannot be confirmed manually");
  ok(R.canConfirmDay(p,1,{completionBlocked:true}),{edit:true});
  const released={cloudActive:true,planReleased:true,isOwner:false};
  assert.equal(R.canConfirmDay(p,2,released).reason,"vize_released");assert.equal(R.canConfirmDay(p,0,released).reason,"vize_released");
  ok(R.canConfirmDay(p,2,{...released,isOwner:true}),{edit:false});
  ok(R.canConfirmDay(p,2,{cloudActive:false,planReleased:true,isOwner:false}),{edit:false}); // local mode has no release
  // full slots required, no duplicates, snapshots frozen from the CURRENT member when new, kept when editing
  assert.equal(R.confirmDay(p,2,["a"]).reason,"lineup_size");assert.equal(R.confirmDay(p,2,["a","a"]).reason,"lineup_size");assert.equal(R.confirmDay(p,2,["a","b","c"]).reason,"lineup_size");
  const renamed=profile({members:[mem("a",{name:"Neu"}),mem("b"),mem("c")],locks:[{locked:true,lineup:["a","b"],snapshots:{a:R.playerSnapshot(mem("a",{name:"Alt"})),b:R.playerSnapshot(mem("b"))}}]});
  const edit=R.confirmDay(renamed,0,["a","c"]);
  assert.equal(edit.entry.snapshots.a.name,"Alt","editing keeps the frozen snapshot");assert.equal(edit.entry.snapshots.c.name,"Spieler c");assert.equal(edit.entry.locked,true);assert.deepEqual(edit.entry.lineup,["a","c"]);
  const fresh=R.confirmDay(renamed,1,["a","b"]);assert.equal(fresh.entry.snapshots.a.name,"Neu","a new day freezes the current state");
  // unlock: only the last confirmed day, Vize blocked while released
  ok(R.canUnlockDay(p,1),{needsConfirmation:true});
  assert.equal(R.canUnlockDay(p,0).reason,"only_last_day");assert.equal(R.canUnlockDay(p,2).reason,"only_last_day");
  assert.equal(R.canUnlockDay(p,1,released).reason,"vize_released");
  assert.equal(R.canUnlockDay(profile(),0).reason,"only_last_day");
});

test("fail-closed: nothing is stored for unresolvable players, invalid team size, invalid days or an empty/odd lineup (independent expected values)",()=>{
  const p={members:[{id:"a",name:"A"},{id:"b",name:"B"}],archivedMembers:[],locks:[],config:{slots:2,days:7}};
  // unknown id: no lineup, no partial snapshot
  assert.deepEqual(R.confirmDay(p,0,["a","missing"]),{ok:false,reason:"unknown_player"});
  assert.deepEqual(R.confirmDay(p,0,["a",""]),{ok:false,reason:"unknown_player"});
  assert.deepEqual(R.confirmDay(p,0,["a",7]),{ok:false,reason:"unknown_player"});
  assert.equal(R.confirmDay(p,0,"ab").ok,false);assert.equal(R.confirmDay(p,0,null).ok,false);
  // team size must be a real CWL size
  for(const slots of [0,-1,1.5,51,NaN,null,undefined,"2"])assert.deepEqual(R.confirmDay({...p,config:{slots,days:7}},0,slots===0?[]:["a","b"]),{ok:false,reason:"invalid_slots"},"slots "+String(slots));
  assert.equal(R.confirmDay({...p,config:{slots:0,days:7}},0,[]).ok,false,"an empty lineup is never accepted");
  // invalid days
  for(const days of [0,8,1.5,NaN,null,undefined])assert.equal(R.confirmDay({...p,config:{slots:2,days}},0,["a","b"]).ok,false,"days "+String(days));
  for(const day of [-1,7,1.5,NaN,"0",null])assert.equal(R.confirmDay(p,day,["a","b"]).ok,false,"day "+String(day));
  // unlock: only a day that is really played
  assert.deepEqual(R.canUnlockDay(p,-1),{ok:false,reason:"only_last_day"});
  assert.equal(R.canUnlockDay(p,0).ok,false,"nothing played yet");
  for(const day of [1.5,NaN,"0",null,undefined,7])assert.equal(R.canUnlockDay({...p,locks:[{locked:true,lineup:["a","b"],snapshots:{}}]},day).ok,false,"unlock day "+String(day));
  assert.equal(R.canUnlockDay({...p,config:{slots:2,days:0},locks:[{locked:true,lineup:["a","b"],snapshots:{}}]},0).ok,false);
  // valid cases stay valid: normal save, archived player, snapshot-only player of an already played day (edit), owner/Vize, API lock untouched
  assert.equal(R.confirmDay(p,0,["a","b"]).ok,true);
  const arch={...p,archivedMembers:[{id:"g",name:"Gegangen"}]};assert.equal(R.confirmDay(arch,0,["a","g"]).ok,true);assert.equal(R.confirmDay(arch,0,["a","g"]).entry.snapshots.g.name,"Gegangen");
  const gone={...p,locks:[{locked:true,lineup:["a","x"],snapshots:{x:R.playerSnapshot({id:"x",name:"Nur Snapshot"})}}]};
  const keep=R.confirmDay(gone,0,["a","x"]);assert.equal(keep.ok,true,"a valid snapshot-only player of a played day can stay");assert.equal(keep.entry.snapshots.x.name,"Nur Snapshot");
  assert.equal(R.confirmDay(gone,0,["a","y"]).reason,"unknown_player","a different unknown player is still rejected");
  assert.equal(R.confirmDay(gone,1,["a","x"]).reason,"unknown_player","the snapshot only belongs to its own day");
  // never rewrites historical data: input profile is not mutated
  const frozen=JSON.stringify(gone);R.confirmDay(gone,0,["a","x"]);R.canUnlockDay(gone,0);assert.equal(JSON.stringify(gone),frozen);
  assert.equal(R.canUnlockDay({...gone},0,{cloudActive:true,planReleased:true,isOwner:false}).reason,"vize_released");
  assert.equal(R.canUnlockDay(gone,0).ok,true);
});

test("fail-closed: inherited object properties are never players or snapshots (constructor, toString, __proto__, ...)",()=>{
  const p={members:[{id:"a",name:"A"},{id:"b",name:"B"}],archivedMembers:[],locks:[{locked:true,lineup:["a","b"],snapshots:{}}],config:{slots:2,days:7}};
  const evil=["constructor","toString","__proto__","hasOwnProperty","valueOf","__defineGetter__","isPrototypeOf"];
  for(const id of evil){
    assert.deepEqual(R.confirmDay(p,0,["a",id]),{ok:false,reason:"unknown_player"},"edit of a played day with id "+id);
    assert.equal(R.lineupPlayer(p,id,0),undefined,"lineupPlayer("+id+")");
    const open={...p,locks:[]};assert.deepEqual(R.confirmDay(open,0,["a",id]),{ok:false,reason:"unknown_player"},"new day with id "+id);
  }
  // normalising a snapshot map must not change prototypes nor lose a real entry whose key looks dangerous
  const raw=JSON.parse('{"__proto__":{"id":"__proto__","name":"Trick"},"constructor":{"id":"constructor","name":"C"},"ok":{"id":"ok","name":"Echt"}}');
  const norm=R.normalizeSnapshots(raw);
  assert.equal(Object.getPrototypeOf(norm),Object.prototype,"prototype untouched");
  assert.equal(norm.ok.name,"Echt");assert.equal(Object.keys(norm).sort().join(),"__proto__,constructor,ok");
  assert.equal(({}).name,undefined,"global Object.prototype untouched");
  // such own entries only resolve for exactly their own played day
  const real={...p,locks:[{locked:true,lineup:["a","constructor"],snapshots:norm}]};
  assert.equal(R.confirmDay(real,0,["a","constructor"]).ok,true,"a real own snapshot entry stays valid");
  assert.equal(R.confirmDay(real,0,["a","constructor"]).entry.snapshots.constructor.name,"C");
  // valid snapshot-only player and current/archived players remain valid
  const gone={...p,archivedMembers:[{id:"g",name:"G"}],locks:[{locked:true,lineup:["a","x"],snapshots:{x:R.playerSnapshot({id:"x",name:"Nur Snapshot"})}}]};
  assert.equal(R.confirmDay(gone,0,["a","x"]).ok,true);assert.equal(R.confirmDay(gone,0,["a","g"]).ok,true);
  // snapshots that are not plain objects are not a source either
  for(const bad of [null,[],"x",5,{x:null},{x:"str"},{x:[1]}])
    assert.equal(R.confirmDay({...p,locks:[{locked:true,lineup:["a","b"],snapshots:bad}]},0,["a","x"]).ok,false,"snapshots "+JSON.stringify(bad));
});
