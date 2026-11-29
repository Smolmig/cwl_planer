const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {JSDOM}=require("jsdom");
const {chromium}=require("playwright");
const html=fs.readFileSync(path.resolve(__dirname,"../cloud-app.html"),"utf8");
const mod=import("../cwl-normal-war-archive.mjs");
const renderer=import("../cwl-current-war.mjs");
const id="11111111-1111-4111-8111-111111111111";
const ctx={active:true,clanId:id,clanTag:"#PYP",userId:"owner",role:"owner"};
function fixture(index=0,name="Enemy"){
 const members=p=>["P","Y","Q","G","R"].map((s,i)=>({tag:"#"+p+"2"+s,name:p+i,mapPosition:i+1,townHallLevel:18,attacks:[],missed:2}));
 const date=new Date(Date.UTC(2026,10,20-index));
 const ended_at=date.toISOString(),started_at=new Date(date.getTime()-86400000).toISOString();
 const war_key="normal:"+started_at+":#PYQ";
 const r={format_version:1,war_key,source_clash_tag:"#PYP",state:"warEnded",teamSize:5,attacksPerMember:2,started_at,ended_at,source:"api",complete:true,result:"draw",
  clan:{tag:"#PYP",name:"Own",stars:0,destructionPercentage:0,attacks:0,members:members("P")},
  opponent:{tag:"#PYQ",name,stars:0,destructionPercentage:0,attacks:0,members:members("Q")}};
 return {clan_id:id,source_clash_tag:"#PYP",war_key,started_at,ended_at,report:r};
}
test("archive validation rejects foreign tenant, incomplete roster, invented misses and result",async()=>{
 const {isArchiveReport,archiveRowMarkup,matchesArchiveSearch,archiveDateRange}=await mod;
 assert.equal(isArchiveReport(fixture(),ctx),true);
 for(const mutate of [r=>r.clan_id="foreign",r=>r.source_clash_tag="#PYQ",r=>r.report.complete=false,r=>r.report.opponent.members.pop(),r=>r.report.clan.members[0].missed=0,r=>r.report.result="win"]){
  const r=fixture();mutate(r);assert.equal(isArchiveReport(r,ctx),false);
 }
 assert.equal(matchesArchiveSearch(fixture(),"ene"),true);assert.equal(matchesArchiveSearch(fixture(),"#pyq"),true);
 assert.equal(matchesArchiveSearch(fixture(),"other"),false);
 assert.match(archiveRowMarkup(fixture(0,"<script>bad</script>")),/&lt;script&gt;/);
 assert.throws(()=>archiveDateRange("2026-11-31",""),/Ungültig/);
 assert.throws(()=>archiveDateRange("2026-11-20","2026-11-19"),/Enddatum/);
 const range=archiveDateRange("2026-11-20","2026-11-20");
 assert.equal(new Date(range.to).getDate(),21);
});
test("archive verifies best stars per defender, including repeated attacks",async()=>{
 const {isArchiveReport}=await mod;
 const row=fixture(),r=row.report;
 const target=r.opponent.members[0].tag;
 for(const [index,stars] of [[0,2],[1,3]]){
  const m=r.clan.members[index];
  m.attacks=[{attackerTag:m.tag,defenderTag:target,stars,destructionPercentage:stars===3?100:80,order:index+1}];
  m.missed=1;
 }
 r.clan.attacks=2;r.clan.stars=3;r.clan.destructionPercentage=20;r.result="win";
 assert.equal(isArchiveReport(row,ctx),true);
 r.clan.stars=5; // Counting both attacks on the same base would invent two stars.
 assert.equal(isArchiveReport(row,ctx),false);
 r.clan.stars=2;
 assert.equal(isArchiveReport(row,ctx),false);
 r.clan.stars=3;
 r.opponent.stars=1; // No opponent attacks were recorded.
 assert.equal(isArchiveReport(row,ctx),false);
});
test("shared details show proved misses only when rendering verified archive",async()=>{
 const {renderWarDetails}=await renderer;
 const r=fixture().report;
 assert.match(renderWarDetails(r,{verifiedArchive:true}),/2 verpasst/);
 assert.doesNotMatch(renderWarDetails(r),/2 verpasst/);
});
test("archive gate, scoped pagination, filters, disclosure and stale clan response",async()=>{
 const {createNormalWarArchiveView}=await mod;
 const dom=new JSDOM(html,{runScripts:"outside-only",url:"https://example.test"});
 const d=dom.window.document,old=global.document;global.document=d;
 try{
  let context={...ctx},calls=[],requests=[];
  const sb={from(table){const args=[["table",table]];const q={};for(const op of ["select","eq","gte","lt","order","range"])q[op]=(...v)=>{args.push([op,...v]);if(op==="range"){calls.push(args);return new Promise(resolve=>requests.push(resolve))}return q};return q}};
  const root=d.getElementById("normalWarArchiveSection");
  let view=createNormalWarArchiveView({sb,context:()=>context,enabled:false,root});
  view.open();assert.equal(root.hidden,true);assert.equal(calls.length,0);
  // The app initializes once. Use a separate DOM node for the enabled instance.
  const activeRoot=root.cloneNode(true);root.replaceWith(activeRoot);
  view=createNormalWarArchiveView({sb,context:()=>context,enabled:true,root:activeRoot});
  view.open();assert.equal(activeRoot.hidden,false);assert.equal(calls.length,1);
  assert.ok(calls[0].some(x=>x.join("|")==="eq|clan_id|"+id));
  assert.ok(calls[0].some(x=>x.join("|")==="eq|source_clash_tag|#PYP"));
  requests.shift()({data:Array.from({length:20},(_,i)=>fixture(i)),error:null});
  await new Promise(r=>setTimeout(r,10));
  const list=d.getElementById("normalWarList");assert.equal(list.children.length,20);
  const first=list.firstElementChild;first.open=true;
  await new Promise(r=>setTimeout(r,10));assert.match(first.textContent,/2 verpasst/);
  d.getElementById("normalWarResult").value="loss"; // not applied
  d.getElementById("normalWarMore").click();
  assert.equal(calls.length,2);assert.equal(calls[1].some(x=>x[1]==="report->>result"),false);
  requests.shift()({data:[fixture(20)],error:null});await new Promise(r=>setTimeout(r,10));
  assert.equal(list.children.length,21);assert.equal(list.firstElementChild,first);assert.equal(first.open,true);
  d.getElementById("normalWarFilters").dispatchEvent(new dom.window.Event("submit",{cancelable:true}));
  assert.equal(calls.length,3);assert.ok(calls[2].some(x=>x.join("|")==="eq|report->>result|loss"));
  context={...ctx,clanId:"foreign"};requests.shift()({data:[fixture()],error:null});
  await new Promise(r=>setTimeout(r,10));assert.equal(list.children.length,0);assert.equal(activeRoot.hidden,true);
 }finally{global.document=old;dom.window.close()}
});
test("archive list and shared details fit both themes and five viewports",{timeout:120000},async()=>{
 const {archiveRowMarkup}=await mod,{renderWarDetails}=await renderer;
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 const staticHtml=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
 try{
  for(const theme of ["arena","light"])for(const width of [320,390,430,1366,1440]){
   const page=await browser.newPage({viewport:{width,height:850}});
   try{
    await page.setContent(staticHtml,{waitUntil:"domcontentloaded"});
    const row=fixture(0,"Sehr langer Gegnername mit mehreren Wörtern");
    const metrics=await page.evaluate(({theme,markup,detail})=>{
     document.documentElement.dataset.theme=theme;document.body.classList.add("cloud-mode");
     document.querySelectorAll(".view.active").forEach(x=>x.classList.remove("active"));
     document.getElementById("view-archive").classList.add("active");
     const root=document.getElementById("normalWarArchiveSection");root.hidden=false;
     document.getElementById("normalWarList").innerHTML=markup;
     const entry=root.querySelector(".normal-war-item");entry.open=true;
     entry.querySelector(".normal-war-detail").innerHTML=detail;
     entry.querySelector(".cw-now-details[data-team=own]").open=true;
     return {scroll:document.documentElement.scrollWidth,controls:[...root.querySelectorAll("input,select,button,summary")].filter(e=>e.getBoundingClientRect().height>0).map(e=>e.getBoundingClientRect().height)};
    },{theme,markup:archiveRowMarkup(row),detail:renderWarDetails(row.report,{verifiedArchive:true})});
    assert.ok(metrics.scroll<=width+3,JSON.stringify({theme,width,metrics}));
    assert.ok(metrics.controls.every(h=>h>=43),JSON.stringify({theme,width,metrics}));
   }finally{await page.close()}
  }
 }finally{await browser.close()}
});
