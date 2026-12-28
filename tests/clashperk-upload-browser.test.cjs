"use strict";
// Real Chromium upload -> original-looking XLSX ZIP with sharedStrings.xml,
// live statistics DOM, owner confirmation, and a mocked single Supabase RPC.
// These fixtures are fully synthetic. Never commit real player exports.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {deflateRawSync}=require("node:zlib");
const {chromium,webkit}=require("playwright");
const testEngine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const engineLabel=process.env.CWL_TEST_BROWSER==="webkit"?"WebKit":"Chromium";

const root=path.resolve(__dirname,"..");
const serve=()=>http.createServer((req,res)=>{
 const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
 if(name==="cloud-sync.mjs"){
  res.writeHead(200,{"Content-Type":"text/javascript"});res.end("export {};");return;
 }
 if(name==="cloud-app.html"||name==="cwl-planning-core.js"||name==="cwl-plan-rules.js"||
    /^[a-z0-9-]+\.mjs$/.test(name)){
  const file=path.join(root,name);
  if(fs.existsSync(file)){
   res.writeHead(200,{"Content-Type":name.endsWith(".html")?"text/html":"text/javascript"});
   res.end(fs.readFileSync(file));return;
  }
 }
 res.writeHead(404);res.end("");
});
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;")
 .replaceAll(">","&gt;").replaceAll('"',"&quot;");
function zip(parts){
 let offset=0;const local=[],central=[];
 for(const [name,contents] of Object.entries(parts)){
  const key=Buffer.from(name),plain=Buffer.from(contents,"utf8");
  const compressed=deflateRawSync(plain);
  const a=Buffer.alloc(30);a.writeUInt32LE(0x04034b50,0);
  a.writeUInt16LE(20,4);a.writeUInt16LE(8,8);
  a.writeUInt32LE(compressed.length,18);a.writeUInt32LE(plain.length,22);
  a.writeUInt16LE(key.length,26);
  local.push(a,key,compressed);
  const b=Buffer.alloc(46);b.writeUInt32LE(0x02014b50,0);
  b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt16LE(8,10);
  b.writeUInt32LE(compressed.length,20);b.writeUInt32LE(plain.length,24);
  b.writeUInt16LE(key.length,28);b.writeUInt32LE(offset,42);
  central.push(b,key);
  offset+=a.length+key.length+compressed.length;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);
 end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);
 end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,cd,end]);
}
function workbook(rows,sheetName){
 const strings=[],lookup=new Map();
 const cell=(value,ref)=>{
  if(typeof value==="number"&&Number.isFinite(value))
   return '<c r="'+ref+'"><v>'+value+'</v></c>';
  const v=String(value??"");
  if(!lookup.has(v)){lookup.set(v,strings.length);strings.push(v)}
  return '<c r="'+ref+'" t="s"><v>'+lookup.get(v)+'</v></c>';
 };
 const xmlRows=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>{
  let col="",n=j+1;
  while(n){col=String.fromCharCode(65+(n-1)%26)+col;n=Math.floor((n-1)/26)}
  return cell(value,col+(i+1));
 }).join("")+'</row>').join("");
 const parts={
  "xl/workbook.xml":'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+esc(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/sharedStrings.xml":'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+strings.map(x=>'<si><t>'+esc(x)+'</t></si>').join("")+'</sst>',
  "xl/worksheets/sheet1.xml":'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+xmlRows+'</sheetData></worksheet>'
 };
 return zip(parts);
}
const head=["Tag","Name","Position","Town Hall","War ID","Attack Order",
 "Attacker Tag","Defender Tag","Stars","New Stars","Destruction","Defender Tag",
 "Defender Name","Defender Position","Defender TH","Attacker Home Clan","Clan Tag",
 "Clan Name","Clan League/Level","Enemy Clan Tag","Enemy Clan Name",
 "Enemy Clan League/Level","War Start Time","Team Size","War Type"];
const missedHead=["Name","Tag","Clan","Enemy Clan","War ID","Ended","War Type","Team Size","Missed"];
const ownTag="#GYY2LGQ";
function attack(id,order=1,options={}){
 const {clan=ownTag,stars=3,player="#8PYL",type="Regular"}=options;
 return [player,"Synthetic Member",1,18,id,order,player,"#2PYL",stars,stars,
  stars===3?100:92,"#2PYL","Synthetic Enemy",1,18,1,clan,
  "Testverband","Master I","#2QPYL","Enemy","Master I",46000+id,2,type];
}
const aFile=(rows,filename="regular.xlsx")=>({name:filename,
 mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 buffer:workbook([head,...rows],"Testverband (#GYY2LGQ)")});
const mFile=(rows)=>({name:"missed.xlsx",
 mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
 buffer:workbook([missedHead,...rows],"Missed Attacks")});
const missed=(id,player="#QPYL",count=2)=>[
 "Synthetic Missing",player,"Testverband","Enemy",id,46000+id+2,
 "Regular",2,count
];
async function setup(page,base,role="owner",showDialog=false){
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(base+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.evaluate(async ({role,showDialog})=>{
  document.body.classList.add("cloud-mode");
  document.querySelectorAll(".view.active").forEach(x=>x.classList.remove("active"));
  document.getElementById("view-stats").classList.add("active");
  const {createCloudStats}=await import("./cwl-stats.mjs?v=browser-xlsx-uat");
  window.testRole=role;
  window.testClan="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  window.testClash="#GYY2LGQ";
  window.testAccept=true;window.testConfirmations=[];window.testCalls=[];
  window.testWars=[];window.testAttacks=[];window.testMissed=[];
  window.testNotices=[];
  const sb={
   from(name){
    const data=name==="cwl_stat_wars"?window.testWars:
      name==="cwl_stat_attacks"?window.testAttacks:
      name==="cwl_stat_missed"?window.testMissed:[];
    return {select(){return this},eq(){return this},in(){return this},order(){return this},
     limit(){return Promise.resolve({data,error:null})},
     range(first,last){return Promise.resolve({data:data.slice(first,last+1),error:null})}};
   },
   async rpc(name,args){
    if(name==="cwl_ranked_overview")return {data:{rows:[]}};
    if(name==="cwl_clashperk_batch"&&!args.p_revision){
     (window.previewBatches??=[]).push(JSON.stringify(args.p_payload));
     const n=args.p_payload.facts.length;
     return {data:{revision:String(window.previewBatches.length),snapshot:"stable",added:n,identical:0,enriched:0,conflicts:0}};
    }
    window.testCalls.push({name,args});
    if(window.testRpcError)return {data:null,error:{
      code:"PGRST202",message:"RPC not installed"
    }};
    if(name!=="cwl_clashperk_batch"||!args.p_revision)throw Error("Unexpected RPC "+name);
    const p=args.p_payload;
    if(window.previewBatches[Number(args.p_revision)-1]!==JSON.stringify(p))throw Error("Changed preview payload");
    let inserted=0;
    for(const w of p.wars)if(!window.testWars.some(x=>x.war_key===w.war_key)){
      inserted++;
      window.testWars.push({...w,source:"import",finalized:true,
       missed_log_complete:false,roster_tags:null});
    }
    for(const a of p.attacks)if(!window.testAttacks.some(x=>x.war_key===a.war_key&&
      x.attacker_tag===a.attacker_tag&&x.attack_order===a.attack_order))
      window.testAttacks.push(a);
    for(const m of p.missed)if(!window.testMissed.some(x=>x.war_key===m.war_key&&
      x.player_tag===m.player_tag))window.testMissed.push(m);
    for(const w of window.testWars){
      const used=p.attacks.filter(a=>a.war_key===w.war_key).length;
      const recorded=window.testAttacks.filter(a=>a.war_key===w.war_key).length;
      const missed=window.testMissed.filter(m=>m.war_key===w.war_key).reduce((n,m)=>n+m.missed_count,0);
      if((used||recorded)+missed===w.team_size*2)w.missed_log_complete=true;
    }
    return {data:{evidence:{added:p.facts.length,enriched:0},inserted,extended:p.wars.length-inserted,attacks:p.attacks.length,
      missed:p.missed.length,completeWars:0,skippedApi:0},error:null};
   }
  };
  window.testStats=createCloudStats({
   sb,context:()=>({active:true,clanId:window.testClan,
    clanTag:window.testClash,role:window.testRole,memberTags:["#8PYL"],
    memberProfiles:[]}),
   notify:x=>window.testNotices.push(x),
   confirmAction:async(text)=>{window.testConfirmations.push(text);return window.testAccept},
   askAction:showDialog?options=>askInlineAction(options):undefined
  });
  await window.testStats.load();
 },{role,showDialog});
 return errors;
}
async function upload(page,files){
 await page.locator("#statsImportFile").setInputFiles(files);
 await page.waitForFunction(()=>!document.getElementById("statsImportButton").disabled);
 return page.evaluate(()=>({
  feedback:document.querySelector("#statsFeedback").textContent,
  confirmations:[...window.testConfirmations],
  calls:window.testCalls.length,
  wars:window.testWars.length,attacks:window.testAttacks.length,
  misses:window.testMissed.length,
  scrollWidth:document.documentElement.scrollWidth,
  viewport:innerWidth,
  importVisible:!document.getElementById("statsImportButton").hidden
 }));
}

test("Real browser: 2-war XLSX + Missed XLSX follows the visible owner upload, confirmation and one-RPC path",{
 timeout:120000
},async()=>{
 const server=serve();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 const browser=await testEngine.launch({headless:true,...(engineLabel==="Chromium"?{args:["--no-sandbox"]}:{})});
 try{
  for(const width of [390,1366]){
   const page=await browser.newPage({viewport:{width,height:820}});
   try{
    const errors=await setup(page,"http://127.0.0.1:"+server.address().port);
    assert.equal(await page.locator("#statsImportButton").isVisible(),true);
    const p=await upload(page,[
     aFile([attack(301,1),attack(301,2),attack(302,1)],"attack-log-regular.xlsx"),
     mFile([missed(301)])
    ]);
    assert.equal(p.calls,1);
    assert.equal(p.wars,2);
    assert.equal(p.attacks,3);
    assert.equal(p.misses,1);
    assert.match(p.feedback,/✓ .*2 neue Kriege.*3 eigene Angriffe/);
    assert.match(p.confirmations[0],/2 normale CWs/);
    assert.match(p.confirmations[0],/Vollständig belegte Kriege: 1/);
    assert.ok(p.scrollWidth<=p.viewport+2,"Upload causes horizontal overflow at "+width);
    assert.equal(errors.length,0,errors.join("\n"));
   }finally{await page.close()}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
});

test("Real browser: cancelling preview, switching clan, viewer role and missing RPC never create an upload",{
 timeout:120000
},async()=>{
 const server=serve();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 const browser=await testEngine.launch({headless:true,...(engineLabel==="Chromium"?{args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:820}});
  try{
   const errors=await setup(page,"http://127.0.0.1:"+server.address().port);
   await page.evaluate(()=>{window.testAccept=false});
   let p=await upload(page,[aFile([attack(311)])]);
   assert.equal(p.calls,0);assert.match(p.feedback,/Import abgebrochen/);
   await page.evaluate(()=>{window.testAccept=true;window.testClash="#2JGC2J8VG"});
   p=await upload(page,[aFile([attack(311)])]);
   assert.equal(p.calls,0);assert.match(p.feedback,/Keine eindeutig zuordenbaren Daten[\s\S]*anderen Clan/);
   // No user data is written if the server side RPC is not yet deployed.
   await page.evaluate(()=>{window.testClash="#GYY2LGQ";window.testRpcError=true});
   p=await upload(page,[aFile([attack(311)])]);
   assert.equal(p.calls,1);assert.match(p.feedback,/noch nicht auf dem Server verfügbar/);
   await page.evaluate(()=>{window.testRole="viewer";window.testStats.render()});
   assert.equal(await page.locator("#statsImportButton").isVisible(),false);
   p=await upload(page,[aFile([attack(311)])]);
   assert.equal(p.calls,1);assert.match(p.feedback,/Nur Besitzer und Vize/);
   assert.equal(errors.length,0,errors.join("\n"));
  }finally{await page.close()}
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
});

test("Real browser: upload attack log, then missed-only file; repeats do not duplicate rows",{
 timeout:120000
},async()=>{
 const server=serve();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 const browser=await testEngine.launch({headless:true,...(engineLabel==="Chromium"?{args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:820}});
  try{
   const errors=await setup(page,"http://127.0.0.1:"+server.address().port);
   let p=await upload(page,[aFile([attack(321,1),attack(321,2)])]);
   assert.equal(p.calls,1);
   assert.equal(p.wars,1);
   assert.equal(p.misses,0);
   p=await upload(page,[mFile([missed(321)])]);
   assert.equal(p.calls,2);
   assert.equal(p.wars,1);
   assert.equal(p.misses,1);
   assert.match(p.confirmations.at(-1),/Verpasste Angriffe CW/);
   assert.match(p.confirmations.at(-1),/Passende gespeicherte Kriege: 1/);
   assert.match(p.confirmations.at(-1),/Nachgewiesene verpasste Angriffe: 2/);
   p=await upload(page,[mFile([missed(321)])]);
   assert.equal(p.wars,1);
   assert.equal(p.misses,1);
   assert.equal(p.calls,2,"Identical evidence needs no database write");
   assert.equal(errors.length,0,errors.join("\n"));
   assert.ok(p.scrollWidth<=p.viewport+2);
  }finally{await page.close()}
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
});

test("Real browser: standalone missed with unknown war gives nearby visible error, no database write",{
 timeout:120000
},async()=>{
 const server=serve();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 const browser=await testEngine.launch({headless:true,...(engineLabel==="Chromium"?{args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:820}});
  try{
   const errors=await setup(page,"http://127.0.0.1:"+server.address().port);
   const p=await upload(page,[mFile([missed(321)])]);
   assert.equal(p.calls,0);
   assert.equal(p.wars,0);
   assert.match(p.feedback,/zuerst die Attack-Logs/);
   assert.equal(await page.locator("#statsFeedback").getAttribute("data-state"),"error");
   // One measurement for both: the page may still be scrolling to the message, two separate reads would compare different scroll positions.
   const [uploadBox,errorBox]=await page.evaluate(()=>["statsImportEntry","statsFeedback"].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return{y:r.y,shown:r.width>0&&r.height>0}}));
   assert.ok(uploadBox.shown&&errorBox.shown&&errorBox.y>=uploadBox.y,JSON.stringify({uploadBox,errorBox}));
   assert.equal(errors.length,0,errors.join("\n"));
  }finally{await page.close()}
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
});

test("ClashPerk preview identifies duplicate workbooks and defaults to complete new wars",{
 timeout:120000
},async()=>{
 const server=serve();await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 const browser=await testEngine.launch({headless:true,...(engineLabel==="Chromium"?{args:["--no-sandbox"]}:{})});
 try{
  for(const width of [390,1366]){
   const page=await browser.newPage({viewport:{width,height:820}});
   try{
    const errors=await setup(page,"http://127.0.0.1:"+server.address().port,"owner",true);
    const rows=[attack(301,1),attack(301,2),attack(302)];
    await page.locator("#statsImportFile").setInputFiles([
     aFile(rows,"Angriffe.xlsx"),aFile(rows,"Kopie.xlsx"),mFile([missed(301)]),
     {name:"Wochenende.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer:workbook([["Weekend","League","Total Loot","Avg. Loot","Total Attacks","Raids Completed",
       "Offensive Reward","Defensive Reward","Trophy Gained","Remark"],
       ["2024-01-05","Gold",1200,200,6,1,100,20,-2,"Stayed"]],"Clan ("+ownTag+")")}
    ]);
    const dialog=page.getByRole("dialog",{name:"ClashPerk-Historie prüfen"});
    await dialog.getByText(/Kopie\.xlsx · Duplikat von Datei 1/).waitFor();
    assert.match(await dialog.innerText(),/Vollständig belegte Kriege: 1 · mit offenen Angaben: 1/);
    assert.equal(await page.evaluate(()=>window.testCalls.length),0);
    const complete=dialog.getByRole("button",{name:"Ohne neue Teilkriege"});
    assert.equal(await complete.evaluate(el=>el.classList.contains("primary")),true);
    assert.match(await dialog.innerText(),/Clankapital · 1 Zeile · 2024-01-05/);
    await complete.focus();
    assert.ok(await complete.evaluate(el=>document.activeElement===el));
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const target=process.env.CWL_CLASHPERK_SCREENSHOTS;
    if(target){
     fs.mkdirSync(target,{recursive:true});
     await dialog.screenshot({path:path.join(target,`ClashPerk-Vorschau-${engineLabel}-${width}.png`)});
    }
    await page.keyboard.press("Enter");
    await page.waitForFunction(()=>!document.getElementById("statsImportButton").disabled);
    assert.deepEqual(await page.evaluate(()=>window.testCalls.map(x=>x.args.p_payload.wars.map(w=>w.war_key))),
     [["cp:301"]]);
    assert.equal(errors.length,0,errors.join("\n"));
   }finally{await page.close()}
  }
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
});
