"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const html=fs.readFileSync(path.join(__dirname,"..","cloud-app.html"),"utf8");
const cleanHtml=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
const start=html.indexOf("function syncMemberExpandedRow(");
const end=html.indexOf("function moveMember(",start);
assert.ok(start>0&&end>start,"incremental member renderer must be available");
const code=`
let memberSearch="",memberFilter="all",memberSearchRenderTimer=null;
const STRENGTH_LABELS={unknown:"Unbekannt",high:"Oft 3★",medium:"Solide",low:"Selten"};
const openMemberDetails=new Set(),openRulePanels=new Set(),openDuplicatePanels=new Set();
const selectedMembers=new Set();let selectionMode=false;
let state={members:[],locks:Array.from({length:7},()=>({locked:false})),config:{days:7,slots:15,memberSort:"manual"}};
let __renderAllCalls=0;
window.CWLCloud={active:false};
function updateBulkBar(){}
function showToast(){}
function manualRosterRestricted(){return false}
function memberById(id){return state.members.find(m=>m.id===id)}
function memberViewSort(){return state.config.memberSort}
function memberMetric(){return "cwl"}
function getVisibleMembers(){return state.members}
function effectiveStatus(m,d){return m.statuses[d]||"auto"}
function duplicateNameKeys(){
 const counts=new Map();
 for(const m of state.members){const n=m.name.toLowerCase();counts.set(n,(counts.get(n)||0)+1)}
 return new Set([...counts].filter(([,n])=>n>1).map(([n])=>n));
}
function esc(v){return String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;").replaceAll("'","&#39;")}
function memberTownHallMarkup(m){return "RH "+(m.townHall||"–")}
function rotationWeightLabel(){return "Ausgewogen"}
function memberCompactPerformance(){return "3★ –"}
function memberPerformance(){return "Noch keine Angriffe erfasst"}
function availabilityLabel(){return ""}
function apiManagedRosterMember(){return false}
function markRosterAbsenceEdit(){}
function editMemberNote(){}
function openTownHallPicker(){}
function openMemberChoicePicker(){}
function openMemberConfigHelp(){}
function renderAll(){__renderAllCalls++}
function setFirstDay(){}
function setOutFromDay(){}
function moveMember(){}
function deleteMember(){}
`+html.slice(html.indexOf("function syncMemberSortOptions("),html.indexOf("function memberMetric(){"))+`\n`+html.slice(html.indexOf("function manualStrengthAllowed(){"),html.indexOf("function memberSelectedForm("))+`\n`+html.slice(start,end)+`
window.__setMembers=(count,duplicates=false)=>{
 state.members=Array.from({length:count},(_,i)=>({
  id:"id"+i,name:duplicates&&i<2?"Duplikat":"Spieler "+i,
  playerTag:"#2PY"+i,participating:true,fixed:i<2,priority:0,
  statuses:Array(7).fill("auto"),townHall:17,threeStar:"unknown",
  note:"",rotationWeight:"balanced",cocSyncState:"active"
 }));
 renderMembers();
 return document.querySelectorAll("#memberList .member").length;
};
window.__memberSets={openMemberDetails,openRulePanels,openDuplicatePanels};
window.__getRenderAllCalls=()=>__renderAllCalls;
`;
test("member cards and rules change locally without rebuilding every row at desktop widths",{timeout:120000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  try{
   await page.setContent(cleanHtml,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cwl-plan-rules.js"),"utf8")});
   await page.addScriptTag({content:code});
   assert.equal(await page.evaluate(()=>window.__setMembers(120,true)),120);
   const result=await page.evaluate(()=>{
    const root=document.getElementById("memberList");
    const first=root.querySelector(".member[data-id='id0']");
    const last=root.querySelector(".member[data-id='id119']");
    const observer=new MutationObserver(()=>{});
    observer.observe(root,{childList:true});
    const t0=performance.now();
    first.querySelector(".member-edit-toggle").click();
    const t1=performance.now();
    const expanded=first.classList.contains("member-expanded")&&
     !first.querySelector(".member-details").classList.contains("hidden")&&
     first.querySelector(".member-edit-toggle").getAttribute("aria-expanded")==="true";
    first.querySelector(".toggle-rules").click();
    const rulesOpen=first.querySelector(".rule-panel").classList.contains("open")&&
     first.querySelector(".toggle-rules").getAttribute("aria-expanded")==="true";
    first.querySelector(".dup-warning").click();
    const dupOpen=!first.querySelector(".duplicate-panel").classList.contains("hidden");
    first.querySelector(".close-duplicate").click();
    const dupClosed=first.querySelector(".duplicate-panel").classList.contains("hidden");
    for(let i=0;i<20;i++){
      first.querySelector(".member-edit-toggle").click();
      first.querySelector(".toggle-rules").click();
    }
    const elapsed=performance.now()-t0;
    const mutations=observer.takeRecords().length;
    observer.disconnect();
    return {expanded,rulesOpen,dupOpen,dupClosed,elapsed,
     sameFirst:first===root.querySelector(".member[data-id='id0']"),
     sameLast:last===root.querySelector(".member[data-id='id119']"),
     mutations,renderAll:window.__getRenderAllCalls(),
     currentRows:root.querySelectorAll(".member").length};
   });
   assert.equal(result.expanded,true);
   assert.equal(result.rulesOpen,true);
   assert.equal(result.dupOpen,true);
   assert.equal(result.dupClosed,true);
   assert.equal(result.sameFirst,true);
   assert.equal(result.sameLast,true);
   assert.equal(result.mutations,0,"list root must not be replaced for visual toggles");
   assert.equal(result.renderAll,0,"visual toggles must not update the saved CWL plan");
   assert.equal(result.currentRows,120);
   console.log("Measured 120-member card interactions:",result.elapsed.toFixed(1),"ms (synthetic Chromium)");
  }finally{await page.close()}
 }finally{await browser.close()}
});
test("mobile member accordion closes the previous card without recreating DOM",{timeout:90000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
   await page.setContent(cleanHtml,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cwl-plan-rules.js"),"utf8")});
   await page.addScriptTag({content:code});
   await page.evaluate(()=>window.__setMembers(18));
   const result=await page.evaluate(()=>{
    const a=document.querySelector(".member[data-id='id0']");
    const b=document.querySelector(".member[data-id='id1']");
    a.querySelector(".member-edit-toggle").click();
    const firstOpen=a.classList.contains("member-expanded");
    b.querySelector(".member-edit-toggle").click();
    return {firstOpen,firstClosed:!a.classList.contains("member-expanded"),
     secondOpen:b.classList.contains("member-expanded"),
     firstAria:a.querySelector(".member-edit-toggle").getAttribute("aria-expanded"),
     secondAria:b.querySelector(".member-edit-toggle").getAttribute("aria-expanded"),
     sameNode:a===document.querySelector(".member[data-id='id0']"),
     openCount:window.__memberSets.openMemberDetails.size,
     renderAll:window.__getRenderAllCalls()};
   });
   assert.equal(result.firstOpen,true);
   assert.equal(result.firstClosed,true);
   assert.equal(result.secondOpen,true);
   assert.equal(result.firstAria,"false");
   assert.equal(result.secondAria,"true");
   assert.equal(result.sameNode,true);
   assert.equal(result.openCount,1);
   assert.equal(result.renderAll,0);
  }finally{await page.close()}
 }finally{await browser.close()}
});
test("rendering manual-order members performs one index-map pass instead of a repeated linear findIndex",()=>{
 const section=html.slice(html.indexOf("function renderMembers(){"),html.indexOf("function moveMember("));
 assert.match(section,/orderIndex=new Map\(state\.members\.map\(\(item,i\)=>\[item\.id,i\]\)\)/);
 assert.match(section,/const idx=orderIndex\.get\(m\.id\)/);
 assert.doesNotMatch(section,/const idx=state\.members\.findIndex\(/);
 assert.doesNotMatch(section,/el\.querySelector\("\.member-edit-toggle"\)\.onclick=.*renderMembers\(/s);
});

test("rapid member searches are batched into one redraw and filters flush a pending search",{timeout:90000},async()=>{
 const searchStart=html.indexOf('document.getElementById("memberSearch").oninput=e=>{');
 const searchEnd=html.indexOf('document.getElementById("summaryList").addEventListener',searchStart);
 assert.ok(searchStart>0&&searchEnd>searchStart,"current filter wiring exists");
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  try{
   await page.setContent(cleanHtml,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:code+"\n"+html.slice(searchStart,searchEnd)});
   const result=await page.evaluate(async()=>{
    window.__setMembers(85);
    const root=document.getElementById("memberList");
    const search=document.getElementById("memberSearch");
    const filter=document.getElementById("memberFilter");
    let redraws=0;
    const observer=new MutationObserver(records=>redraws+=records.filter(x=>x.target===root).length);
    observer.observe(root,{childList:true});
    for(const query of ["A","Al","Alp","Alpha","Alpha "]){
     search.value=query;
     search.dispatchEvent(new Event("input",{bubbles:true}));
    }
    await new Promise(resolve=>setTimeout(resolve,140));
    const afterTyping=redraws;
    search.value="B";
    search.dispatchEvent(new Event("input",{bubbles:true}));
    filter.value="fixed";
    filter.dispatchEvent(new Event("change",{bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,140));
    const afterFilter=redraws;
    observer.disconnect();
    return {afterTyping,afterFilter,query:memberSearch,filter:memberFilter};
   });
   assert.equal(result.afterTyping,1,"rapid typing must rebuild the list once, not per keystroke");
   assert.equal(result.afterFilter,2,"changing a filter must cancel the queued duplicate redraw");
   assert.equal(result.query,"B");
   assert.equal(result.filter,"fixed");
  }finally{await page.close()}
 }finally{await browser.close()}
});

test("Form 2.0 member cards use actual rendering and selected metric at desktop and mobile widths",{timeout:120000},async()=>{
 const fs=require("node:fs");
 const path=require("node:path");
 const core=await import("../cwl-stats-core.mjs");
 const compare=core.compareMemberFormV2.toString();
 const formHelpers=html.slice(html.indexOf("function memberViewSort(){"),html.indexOf("function availabilityLabel("));
 const th=html.slice(html.indexOf("function memberTownHallMarkup("),html.indexOf("function rotationWeightLabel("));
 const form=html.slice(html.indexOf("function memberPerformance(m){"),html.indexOf("window.CWLRefreshMembers="));
 const binding=html.match(/document\.getElementById\("memberMetricSelect"\)\.onchange=e=>[^\n]+/)[0]+"\n"+html.match(/document\.getElementById\("memberSortSelect"\)\.onchange=e=>[^\n]+/)[0];
 const fixture=code
   .replace('function memberViewSort(){return state.config.memberSort}','')
   .replace('function memberMetric(){return "cwl"}','')
   .replace('function getVisibleMembers(){return state.members}','function getVisibleMembers(){return getDisplayMembers()}')
   .replace('function memberTownHallMarkup(m){return "RH "+(m.townHall||"–")}','')
   .replace('function memberPerformance(){return "Noch keine Angriffe erfasst"}','')
   +formHelpers+th+form+"\n"+html.slice(html.indexOf("function applyMemberMetric("),html.indexOf("// Member removal flows"))+"\n"+binding+"\n"+`
 let preference="performance",metricPreference="cw";
 const models={};
 window.CWLCloud={active:true,getActiveClanId:()=>"fixture",hasApiClan:()=>true,isViewer:()=>false,getMemberSortPreference:()=>preference,setMemberSortPreference:v=>{preference=v},getMemberMetricPreference:()=>metricPreference,setMemberMetricPreference:v=>{metricPreference=v}};
 window.CWLCloudStats={getMemberFormV2:tag=>models[tag],compareMemberFormV2:`+compare+`};
 const m=(tag,name,score,cwl,quality,clan)=>({tag,name,score,cwl,quality,clan});
 const people=[m("#PYYY","Aktuell sehr gut",84,68,0,"United Fighters"),m("#PQLV","Zweitclan-Spieler",76,92,1,"UF 2"),m("#8PYL","Ältere Daten",98,82,3,"United Fighters"),m("#QPYL","Noch keine Daten",null,null,4,"")];
 for(const p of people){
  const v=(score,tier,season)=>({formIndex:score,performanceIndex:score,averageStars:score===null?null:score/100*3,hitRate:score===null?null:score,attacks:tier===0?12:tier===1?4:tier===3?10:0,warCount:tier===0?6:tier===1?2:0,
   currentReliability:score===null||tier===3?null:tier===1?80:100,currentMissedKnown:tier===1?1:0,tier,season,historical:tier===3,newest:"2026-09-10",sourceClans:p.clan?[p.clan]:[]});
  models[p.tag]={cw:v(p.score,p.quality),cwl:v(p.cwl,p.cwl===null?4:0,"2026-11"),combined:v(p.score,p.quality),historyPartial:p.quality===1};
 }
 state.members=people.map((p,i)=>({id:"id"+i,name:p.name,playerTag:p.tag,participating:true,fixed:i===0,priority:0,statuses:Array(7).fill("auto"),townHall:19,threeStar:"unknown",note:"",rotationWeight:"balanced",cocOrder:i,cocSyncState:"active"}));
 document.body.classList.add("cloud-mode","cloud-role-owner");
 for(const node of document.querySelectorAll(".view"))node.classList.toggle("active",node.id==="view-members");
 document.getElementById("view-members").classList.add("active");
 renderMembers();
 window.__fullRoster=()=>{
  const base=state.members.slice();
  const chars="0289PYLQGRJCUV";
  for(let i=4;i<55;i++){
   const sample=base[i%4],tag="#Q"+chars[Math.floor(i/14)]+chars[i%14]+"2";
   models[tag]=models[sample.playerTag];
   state.members.push({...sample,id:"id"+i,playerTag:tag,name:i%7===0?"Sehr langer Spielername "+i:"Testspieler "+i,participating:i<50&&i%8!==0,fixed:i%9===0,cocOrder:i,cocSyncState:i>=50?"former":"active"});
  }
  renderMembers();
 };
 `;
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const width of [320,390,430,768,1366,1440,1920,2560,3440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   try{
    await page.route("https://assets.clashk.ing/**",route=>route.abort());
    await page.setContent(cleanHtml,{waitUntil:"domcontentloaded"});
    await page.addScriptTag({content:require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cwl-plan-rules.js"),"utf8")});
    await page.addScriptTag({content:fixture});
    const result=await page.evaluate(()=>{
     const ids=()=>Array.from(document.querySelectorAll("#memberList .member"),x=>x.dataset.id);
     const main=()=>document.querySelector("#memberList .member .member-form-main strong")?.textContent;
     const cw=ids(),cwValue=main();
     const select=document.getElementById("memberSortSelect"),metric=document.getElementById("memberMetricSelect");if([...select.options].map(x=>x.value).join(",")!=="manual,coc-order,name,th-desc,performance")throw Error("native menu must contain exactly five options");metric.value="cwl";metric.dispatchEvent(new Event("change",{bubbles:true}));
     const cwl=ids(),cwlValue=main();
     metric.value="combined";metric.dispatchEvent(new Event("change",{bubbles:true}));
     const combined=ids(),combinedValue=main();metric.value="stars";metric.dispatchEvent(new Event("change",{bubbles:true}));const stars=ids(),starsValue=main();metric.value="combined";metric.dispatchEvent(new Event("change",{bubbles:true}));
     const cards=Array.from(document.querySelectorAll("#memberList .member"));
     const overflow=cards.some(x=>x.scrollWidth>x.clientWidth+2);
     const coverage=document.getElementById("memberFormCoverage");
     const brief=cards[0].querySelector(".member-brief"),snapshot=cards[0].querySelector(".member-snapshot");
     const sortWidth=select.getBoundingClientRect().width;
     const listWidth=document.getElementById("memberList").getBoundingClientRect().width;
     const contentWidth=document.querySelector("main.content").getBoundingClientRect().width;
     const columns=getComputedStyle(cards[0]).gridTemplateColumns.split(/\s+/).length;
     const rowYs=cards.map(c=>c.getBoundingClientRect().top);
     return {cw,cwValue,cwl,cwlValue,combined,combinedValue,stars,starsValue,overflow,coverageVisible:coverage.getBoundingClientRect().height>0,briefWidth:brief.getBoundingClientRect().width,snapshotWidth:snapshot.getBoundingClientRect().width,sortWidth,listWidth,contentWidth,columns,rowYs,shared:window.__getRenderAllCalls(),formText:document.getElementById("memberList").textContent};
    });
    assert.deepEqual(result.cw,["id0","id1","id2","id3"]);
    assert.equal(result.cwValue,"84");
    assert.deepEqual(result.cwl,["id1","id2","id0","id3"]);
    assert.equal(result.cwlValue,"92");
    assert.deepEqual(result.combined,result.cw);assert.equal(result.combinedValue,"84");
    assert.deepEqual(result.stars,result.cw);assert.equal(result.starsValue,"2,52");
    assert.equal(result.shared,0);assert.equal(result.overflow,false,"member card overflow at "+width);
    assert.match(result.formText,/UF 2/);assert.match(result.formText,/Nur ältere Daten/);
    assert.equal(result.coverageVisible,true,"partial-source warning must be visible at "+width);
    assert.ok(result.rowYs.every((y,i,a)=>i===0||y>a[i-1]),"one player per aligned row");
    if(width<=430){assert.ok(result.sortWidth>=90,"sort label needs sufficient width beside metric selector and compact multi-select");assert.equal(result.columns,3);}
    if(width===3440){assert.ok(result.contentWidth>=1500&&result.contentWidth<=1900,"bounded comparison workspace: "+JSON.stringify(result));assert.ok(result.listWidth>=1400,"desktop roster has enough space");assert.equal(result.columns,5);}
    if(process.env.CWL_UX_SCREENSHOTS){
     const target=process.env.CWL_UX_SCREENSHOTS;fs.mkdirSync(target,{recursive:true});
     await page.locator("#view-members").screenshot({path:path.join(target,"members-"+width+".png"),animations:"disabled",timeout:10000});
    }
    if([320,390,1366,3440].includes(width)){
     await page.evaluate(()=>window.__fullRoster());
     for(const theme of ["arena","light"]){
      await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;window.scrollTo(0,0)},theme);
      const full=await page.evaluate(()=>{
       const cards=[...document.querySelectorAll("#memberList>.member")],r=cards[0].getBoundingClientRect();
       const toolbar=document.querySelector(".members-toolbar").getBoundingClientRect();
       const sortRect=document.getElementById("memberSortSelect").getBoundingClientRect(),multiRect=document.getElementById("selectMembersBtn").getBoundingClientRect();
       const metricRect=document.getElementById("memberMetricSelect").getBoundingClientRect();const sameActionRow=Math.abs(sortRect.top-multiRect.top)<=4&&metricRect.left>=sortRect.right-1&&multiRect.left>=metricRect.right-1&&multiRect.width>=44;
       const nav=document.querySelector(".bottomnav")?.getBoundingClientRect();
       const limit=nav&&nav.top>0?nav.top:innerHeight;
       const visibleRows=cards.filter(c=>{const b=c.getBoundingClientRect();return b.top>=0&&b.bottom<=limit}).length;
       return {count:cards.length,scroll:document.documentElement.scrollWidth,width:innerWidth,firstHeight:r.height,toolbarHeight:toolbar.height,visibleRows,sameActionRow,nameClipped:cards.filter(c=>c.getBoundingClientRect().top<innerHeight&&c.getBoundingClientRect().bottom>0).some(c=>{const n=c.querySelector(".member-name-label");return n&&n.clientWidth>0&&(n.scrollWidth>n.clientWidth+2||getComputedStyle(n).textOverflow==="ellipsis")}),sortWidth:document.getElementById("memberSortSelect").getBoundingClientRect().width,filterWidth:document.querySelector(".member-filters").getBoundingClientRect().width,overflow:cards.some(c=>c.scrollWidth>c.clientWidth+2),countText:document.getElementById("memberVisibleCount").textContent};
      });
      assert.equal(full.count,55);
      assert.match(full.countText,/55 von 55 im Plan · inkl\. Ausgetretene/);
      assert.ok(full.scroll<=width+2,"full roster page overflow "+theme+" "+width+" "+JSON.stringify(full));
      assert.equal(full.overflow,false,"full roster card overflow "+theme+" "+width);
      assert.equal(full.nameClipped,false,"visible player name truncated "+theme+" "+width);
      if(width===390){assert.ok(full.firstHeight<=115,"mobile compact row density "+JSON.stringify(full));assert.ok(full.toolbarHeight<=155,"toolbar must not dominate the viewport "+JSON.stringify(full));assert.equal(full.sameActionRow,true,"sort and multi-select must share a row");assert.ok(full.visibleRows>=4,"at least four complete player rows initially visible "+JSON.stringify(full));}
      if(width===3440){assert.ok(full.sortWidth<=400&&full.filterWidth<1000,"oversized desktop controls "+JSON.stringify(full));assert.ok(full.firstHeight<=120,"desktop row density "+JSON.stringify(full));}
      if(process.env.CWL_UX_SCREENSHOTS)await page.screenshot({path:path.join(process.env.CWL_UX_SCREENSHOTS,"members-full-"+theme+"-"+width+".png"),animations:"disabled",timeout:10000});
     }
    }
   }finally{await page.close()}
  }
 }finally{await browser.close()}
});

test("linked-clan identical names with unique valid tags are distinguished without warnings; real identity gaps remain",{timeout:90000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
   await page.setContent(cleanHtml,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cwl-plan-rules.js"),"utf8")});
   await page.addScriptTag({content:code});
   const result=await page.evaluate(()=>{
    window.__setMembers(4,true);
    const root=document.getElementById("memberList");
    const a=state.members[0],b=state.members[1];
    a.playerTag="#2PYQ";b.playerTag="#2PYV";
    renderMembers();
    const local=root.querySelectorAll(".dup-warning").length;
    window.CWLCloud={active:true,hasApiClan:()=>true};
    renderMembers();
    const resolved=root.querySelectorAll(".dup-warning").length;
    const tags=[...root.querySelectorAll(".member-identity-tag")].map(e=>e.textContent);
    b.playerTag="";renderMembers();
    const missing=[...root.querySelectorAll(".member:has(.dup-warning)")].map(e=>e.dataset.id);
    b.playerTag="#2PYQ";renderMembers();
    const conflict=root.querySelectorAll(".dup-warning").length;
    b.playerTag="#2PYV";renderMembers();
    const recovered=root.querySelectorAll(".dup-warning").length;
    return {local,resolved,tags,missing,conflict,recovered};
   });
   assert.deepEqual(result,{local:2,resolved:0,tags:["#2PYQ","#2PYV"],missing:["id1"],conflict:2,recovered:0});
  }finally{await page.close()}
 }finally{await browser.close()}
});

test("API member without recent comparable hits has no manual strength picker; offline retains it",{timeout:90000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
   await page.setContent(cleanHtml,{waitUntil:"domcontentloaded"});
   await page.addScriptTag({content:require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cwl-plan-rules.js"),"utf8")});
   await page.addScriptTag({content:code});
   await page.evaluate(()=>{window.CWLCloud={active:true,hasApiClan:()=>true};window.CWLCloudStats={getMemberFormV2:()=>({cw:{attacks:0,tier:4},cwl:{attacks:0,tier:4},combined:{attacks:0,tier:4}})};window.__setMembers(1)});
   assert.equal(await page.locator("#memberList .member-strength-picker,#memberList .member-strength").count(),0);
   assert.match(await page.locator("#memberList .member-stat-automatic").textContent(),/Zu wenig Vergleichsdaten/);
   await page.evaluate(()=>{window.CWLCloudStats.getMemberFormV2=()=>({cw:{attacks:2,tier:2,previousRh:true}});window.__setMembers(1)});
   assert.match(await page.locator("#memberList .member-stat-automatic").textContent(),/3★-Werte aus Statistik/);
   await page.evaluate(()=>{window.CWLCloud={active:false};window.__setMembers(1)});
   assert.equal(await page.locator("#memberList .member-strength-picker").count(),1);
   assert.equal(await page.evaluate(()=>window.__getRenderAllCalls()),0);
  }finally{await page.close()}
 }finally{await browser.close()}
});
