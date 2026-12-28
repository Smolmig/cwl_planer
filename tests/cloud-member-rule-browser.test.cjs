"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium,webkit}=require("playwright"),engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const root=path.resolve(__dirname,".."),read=name=>fs.readFileSync(path.join(root,name),"utf8");
const core=require("../cwl-planning-core.js"),copy=v=>JSON.parse(JSON.stringify(v));
const source=read("cloud-sync.mjs");
const block=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
const helpers=block("async function loadCloudProfile(","async function applyVerifiedPause(")+block("function hideChangeToast()","function describeRemoteEvent(");
const prelude=read("tests/fixtures/member-rule-browser-prelude.js");
const abc="0289PYLQGRJCUV",tag=i=>"#P"+abc[Math.floor(i/13)%13]+abc[i%13];
const now=Date.parse("2026-12-03T15:00:00Z");
const members=Array.from({length:20},(_,i)=>({id:"m"+i,name:"Spieler "+i,playerTag:tag(i+15),participating:true,fixed:false,targetDays:null,rotationWeight:"balanced",statuses:Array(7).fill("auto"),townHall:19}));
const round={day:1,available:true,warTag:"#2PR",state:"preparation",teamSize:15,startTime:"20261203T220000.000Z",endTime:"20261204T220000.000Z",clan:{tag:"#2PQ",members:members.slice(0,15).map(m=>({tag:m.playerTag,name:m.name,townHallLevel:19,attacks:[]}))},opponent:{tag:"#2PV",members:[]}};
const payload={ok:true,active:true,clanTag:"#2PQ",season:"2026-12",warCount:7,rounds:[round,...Array.from({length:6},(_,i)=>({day:i+2,available:false}))]};
const initial={id:"browser-merge",name:"Testclan",members,archivedMembers:[],archives:[],config:{slots:15,days:7},locks:Array.from({length:7},()=>({locked:false,lineup:[]})),cwlLive:{clanTag:payload.clanTag,season:payload.season,warCount:7,rounds:copy(payload.rounds)}};
const scopes={A:{actor:"actor-a",role:"owner"},B:{actor:"actor-b",role:"editor"}};
for(const s of Object.values(scopes))Object.assign(s,{clanId:"test-clan",clanTag:"#2PQ",cycleId:"test-cycle",season:"2026-12",locked:false});
const files=new Set(["cloud-app.html","cwl-planning-core.js","cwl-plan-rules.js","cwl-live-core.mjs","clan-management-core.js","clan-management-missed-core.js","clan-management-cw-core.js","clan-management-cw-view.js","cwl-deployment-filters.js","cwl-plan-whatif.js","cloud-member-rule-retry.mjs","cloud-member-rule-merge.mjs"]);
test("two isolated browser sessions: real member controls and checked merge",{timeout:90000},async()=>{
 const {checkMemberRuleCommit}=await import("../cloud-member-rule-server-guard.mjs");
 const db={revision:4,profile:null,checked:0,ordinary:0,commits:[]};
 const server=http.createServer(async(req,res)=>{
  const name=new URL(req.url,"http://localhost").pathname.slice(1);
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(name==="fixture"){
   try{
    let raw="";for await(const chunk of req)raw+=chunk;
    const body=JSON.parse(raw),scope=scopes[body.session];assert.ok(scope);
    let response;
    if(body.action==="read"){
     const row={cwl_clan_memberships:{role:scope.role},cwl_clans:{clash_tag:scope.clanTag,owner_user_id:"actor-a"},cwl_plan_review_state:{cycle_id:scope.cycleId,season:scope.season,locked:false},cwl_cloud_profiles:{revision:db.revision,profile_json:db.profile}}[body.table];
     assert.ok(row);response={data:row,error:null};
    }else if(body.action==="ordinary"){
     db.ordinary++;
     if(body.revision!==db.revision)response={data:[],error:null};
     else{db.profile=copy(body.profile);db.revision++;db.commits.push(scope.actor);response={data:[{revision:db.revision}],error:null}}
    }else if(body.action==="checked"){
     db.checked++;
     response={data:await checkMemberRuleCommit({request:body.request,authenticatedActor:scope.actor,core,clock:()=>now,
      readAuthorized:async()=>({scope,revision:db.revision,profile:copy(db.profile)}),
      observeClash:async()=>({observedAt:now,payload:copy(payload)}),
      atomicCommit:async v=>{
       if(v.expectedRevision!==db.revision)return {ok:false,written:false};
       if(v.requiresWrite){db.profile=copy(v.profile);db.revision++;db.commits.push(scope.actor)}
       return {ok:true,written:v.requiresWrite,revision:db.revision};
      }}),error:null};
    }else throw Error("unknown action");
    res.writeHead(200,{"content-type":"application/json"});res.end(JSON.stringify(response));
   }catch(e){res.writeHead(500);res.end(JSON.stringify({error:e.message}))}
   return;
  }
  if(!files.has(name)){res.writeHead(404);res.end();return}
  res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html; charset=utf-8":"text/javascript; charset=utf-8"});res.end(read(name));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
  const contexts=await Promise.all([browser.newContext({viewport:{width:1366,height:900}}),browser.newContext({viewport:{width:390,height:844},hasTouch:true})]);
  const pages=await Promise.all(contexts.map(c=>c.newPage())),errors=[];
  for(const page of pages){
   page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(12000);
   await page.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:")?r.continue():r.abort());
   await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  }
  db.profile=await pages[0].evaluate(p=>window.CWLLegacy.normalize(p),initial);
  for(let i=0;i<pages.length;i++){
   const session=i?"B":"A",scope=scopes[session];
   await pages[i].evaluate(({prelude,helpers,profile,session,scope})=>{
    const setup=new Function("profile","session","scope",prelude+"\n"+helpers+"\nreturn {save:()=>writeCloud(),reload:()=>loadCloudProfile(true),status:()=>({revision,blocked,changed:!!changedSerial,profile:storage.getProfile()})};");
    window.__merge=setup(profile,session,scope);
   },{prelude,helpers,profile:db.profile,session,scope});
   await pages[i].locator('.navbtn[data-view="members"]').click();
  }
  const [a,b]=pages;
  async function rule(page,id,day,times=1){
   const row=page.locator('.member[data-id="'+id+'"]');
   const detail=row.locator(".member-edit-toggle");if(await detail.getAttribute("aria-expanded")!=="true")await detail.click();
   // Cloud member cards already expose day rules when expanded.
   const toggle=row.locator(".toggle-rules");if(await toggle.isVisible()&&await toggle.getAttribute("aria-expanded")!=="true")await toggle.click();
   const button=row.locator('.rulebtn[data-day="'+day+'"]');for(let i=0;i<times;i++)await button.click();
  }
  await rule(a,"m0",2);await rule(b,"m1",3,2);
  await a.evaluate(()=>window.__merge.save());await b.evaluate(()=>window.__merge.save());
  assert.equal(db.revision,6);assert.equal(db.ordinary,2);assert.equal(db.checked,1);
  assert.equal(db.profile.members[0].statuses[2],"must");assert.equal(db.profile.members[1].statuses[3],"out");
  assert.deepEqual(db.commits,["actor-a","actor-b"]);
  assert.equal(await b.locator("#cloudChangeNotice").evaluate(n=>n.hidden),true);
  assert.match(await b.locator('.member[data-id="m1"] .rulebtn[data-day="3"]').textContent(),/RAUS/);
  assert.equal(await b.evaluate(()=>window.__merge.status().changed),false);
  await a.evaluate(()=>window.__merge.reload());
  await rule(a,"m2",4);await rule(b,"m2",4,2);
  await a.evaluate(()=>window.__merge.save());await b.evaluate(()=>window.__merge.save());
  assert.equal(db.revision,7);assert.equal(db.checked,1);
  assert.equal(db.profile.members[2].statuses[4],"must");
  assert.equal(await b.evaluate(()=>window.__merge.status().profile.members[2].statuses[4]),"out");
  assert.equal(await b.evaluate(()=>window.__merge.status().blocked),true);
  assert.match(await b.locator("#cloudChangeText").textContent(),/Spieler 2.*Tag 5.*Du RAUS, Cloud MUSS/);
  assert.equal(await b.locator("#cloudChangeNotice").evaluate(n=>n.hidden),false);
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
});
