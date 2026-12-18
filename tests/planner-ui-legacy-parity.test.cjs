"use strict";
// Characterization of the EXISTING app's inline lock rules (cloud-app.html, v1.74.0) against the shell adapter.
// The legacy functions are extracted from the real source text, so this test breaks when either side drifts.
// Purpose: no second, silently diverging implementation of historical-lineup rules (docs/APP_SHELL_PARITY_MATRIX.md).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const imp=name=>import(path.join(root,"planner-ui",name));

function legacy(names,state){
  const src=names.map(n=>{
    const m=html.match(new RegExp("^function "+n+"\\(.*$","m"));
    assert.ok(m,"legacy function "+n+" not found in cloud-app.html (renamed? update the parity matrix)");
    return m[0];
  }).join("\n");
  return new Function("state",src+"\nreturn {"+names.join(",")+"}")(state);
}
const legacyNames=["memberById","playerSnapshot","lineupPlayer","playedPrefixLength","lastUnlockableDay","usedInLockedDay"];
const mem=(id,over={})=>({id,name:"Spieler "+id,playerTag:"#T"+id,townHall:15,threeStar:"medium",fixed:false,...over});

test("legacy parity: playerSnapshot freezes exactly the same fields",async()=>{
  const {playerSnapshot}=await imp("plan-adapter.mjs");
  const L=legacy(legacyNames,{members:[],archivedMembers:[],locks:[],config:{days:7}});
  for(const m of [mem("a"),mem("b",{playerTag:undefined,fixed:1}),mem("c",{townHall:null,threeStar:"unknown",extra:"x"})])
    assert.deepEqual(playerSnapshot(m),L.playerSnapshot(m));
});

test("legacy parity: played prefix, last unlockable day and 'used in locked day'",async()=>{
  const {playedDaysOf}=await imp("plan-adapter.mjs");
  const cases=[
    [],[{locked:true,lineup:["a"]}],
    [{locked:true,lineup:["a"]},{locked:true,lineup:["b"]},{locked:false,lineup:[]}],
    [{locked:true,lineup:["a"]},{locked:false,lineup:[]},{locked:true,lineup:["c"]}],
  ];
  for(const locks of cases){
    const L=legacy(legacyNames,{members:[],archivedMembers:[],locks,config:{days:7}});
    // shell: lockedLineups is the single source (day -> ids)
    const lockedLineups=Object.fromEntries(locks.map((l,i)=>[i,l.locked?l.lineup:null]).filter(x=>x[1]));
    const played=playedDaysOf(lockedLineups);
    const prefix=(()=>{let n=0;while(played.includes(n))n++;return n})();
    assert.equal(prefix,L.playedPrefixLength(),"playedPrefixLength "+JSON.stringify(locks));
    assert.equal(played.length?Math.max(...played):-1,L.lastUnlockableDay(),"lastUnlockableDay "+JSON.stringify(locks));
    for(const id of ["a","b","c","zz"])
      assert.equal(played.some(d=>lockedLineups[d].includes(id)),L.usedInLockedDay(id),"usedInLockedDay "+id);
  }
});

test("legacy parity: a played day shows the frozen snapshot over the current member, also for archived members",async()=>{
  const {lineupPlayer,playerSnapshot}=await imp("plan-adapter.mjs");
  const current=mem("a",{name:"Neu umbenannt",townHall:16});
  const frozen=playerSnapshot(mem("a",{name:"Alt",townHall:15}));
  const gone=mem("g",{name:"Ausgetreten"});
  const legacyState={members:[current],archivedMembers:[gone],locks:[{locked:true,lineup:["a","g"],snapshots:{a:frozen}},{locked:false,lineup:[]}],config:{days:7}};
  const L=legacy(legacyNames,legacyState);
  const shellState={members:[current],archivedMembers:[gone],lockedSnapshots:{0:{a:frozen}}};
  for(const [id,day] of [["a",0],["a",1],["g",0],["g",1],["unknown",0]]){
    assert.deepEqual(lineupPlayer(shellState,id,day)??undefined,L.lineupPlayer(id,day)??undefined,`lineupPlayer(${id},day ${day})`);
  }
});
