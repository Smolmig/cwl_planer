"use strict";
// Clan Members carry no export date. Proven file timestamp (ZIP entries) or a user-chosen date, within plausible bounds,
// only after a conscious confirmation in the integrated panel. Synthetic data only.
const {test,before}=require("node:test");
const assert=require("node:assert/strict");
const {deflateRawSync}=require("node:zlib");
const fs=require("node:fs");
const path=require("node:path");
const {JSDOM}=require("jsdom");
const root=path.resolve(__dirname,"..");
const load=f=>import(require("node:url").pathToFileURL(path.join(root,f)).href);
global.DOMParser=new JSDOM("").window.DOMParser;
const clan="#99JP2RL2",NOW=Date.UTC(2026,11,18);
let X,E;
before(async()=>{X=await load("cwl-clashperk-xlsx.mjs");E=await load("cwl-clashperk-evidence.mjs")});

const dos=(y,m,d,h=12,min=0)=>({date:((y-1980)<<9)|(m<<5)|d,time:(h<<11)|(min<<5)});
function zip(parts,stamp){
 const local=[],central=[];let offset=0;
 Object.entries(parts).forEach(([name,contents],i)=>{
  const key=Buffer.from(name),plain=Buffer.from(contents,"utf8"),packed=deflateRawSync(plain),t=Array.isArray(stamp)?stamp[i%stamp.length]:stamp;
  const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(20,4);l.writeUInt16LE(8,8);
  l.writeUInt32LE(packed.length,18);l.writeUInt32LE(plain.length,22);l.writeUInt16LE(key.length,26);
  local.push(l,key,packed);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);
  c.writeUInt16LE(t.time,12);c.writeUInt16LE(t.date,14);
  c.writeUInt32LE(packed.length,20);c.writeUInt32LE(plain.length,24);c.writeUInt16LE(key.length,28);c.writeUInt32LE(offset,42);
  central.push(c,key);offset+=30+key.length+packed.length;
 });
 const cdir=Buffer.concat(central),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);
 end.writeUInt32LE(cdir.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,cdir,end]);
}
const sheetXml=rows=>'<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+
 rows.map((cells,i)=>'<row r="'+(i+1)+'">'+cells.map((v,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+v+"</t></is></c>").join("")+"</row>").join("")+"</sheetData></worksheet>";
const xlsx=(stamp)=>zip({
 "xl/workbook.xml":'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet" sheetId="1" r:id="rId1"/></sheets></workbook>',
 "xl/_rels/workbook.xml.rels":'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 "xl/worksheets/sheet1.xml":sheetXml([["A","B"],["x","y"]])
},stamp);
const file=(buffer,lastModified)=>({name:"m.xlsx",size:buffer.length,lastModified,arrayBuffer:async()=>buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)});
const needsStream=typeof DecompressionStream!=="undefined";

test("the export date is read from the ZIP entries only when every entry agrees; 1980 or mixed days are no proof",async t=>{
 if(!needsStream)return t.skip("no DecompressionStream");
 const read=async stamp=>(await X.readClashPerkXlsx(file(xlsx(stamp)))).exportedAt;
 assert.equal(await read(dos(2026,12,15)),"2026-12-15");
 assert.equal(await read([dos(2026,12,15,23,59),dos(2026,12,16,0,1)]),"2026-12-16","around midnight the later day is used");
 assert.equal(await read({date:0,time:0}),null,"DOS zero date = nothing was written");
 assert.equal(await read(dos(2019,5,5)),null,"implausibly old");
 assert.equal(await read([dos(2026,12,15),dos(2026,12,1)]),null,"entries disagree");
 const workbook=await X.readClashPerkXlsx(file(xlsx(dos(2026,12,15))));
 assert.ok(!JSON.stringify(workbook).includes("2026-12-15"),"the proof is not part of the fingerprinted content");
});

test("reports carry the proven date and, separately, the weak file date",async t=>{
 if(!needsStream)return t.skip("no DecompressionStream");
 const ATTACK=["Tag","Name","Position","Town Hall","War ID","Attack Order","Attacker Tag","Defender Tag","Stars","New Stars","Destruction","Defender Tag","Defender Name","Defender Position","Defender TH","Attacker Home Clan","Clan Tag","Clan Name","Clan League/Level","Enemy Clan Tag","Enemy Clan Name","Enemy Clan League/Level","War Start Time","Team Size","War Type"];
 const hit=["#8PYL","E",1,18,1,1,"#8PYL","#2PYL",3,3,100,"#2PYL","Enemy",1,18,1,clan,"United Fighters","Master I","#2QPYL","Opponent","Master I",46001,2,"normal"];
 const cells=(row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
  let n=j+1,col="";while(n){col=String.fromCharCode(65+(n-1)%26)+col;n=Math.floor((n-1)/26)}
  return typeof v==="number"?'<c r="'+col+(i+1)+'"><v>'+v+"</v></c>":'<c r="'+col+(i+1)+'" t="inlineStr"><is><t>'+v+"</t></is></c>";
 }).join("")+"</row>";
 const sheet='<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+[ATTACK,hit].map(cells).join("")+"</sheetData></worksheet>";
 const buffer=zip({
  "xl/workbook.xml":'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="United Fighters (#99JP2RL2)" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/worksheets/sheet1.xml":sheet
 },dos(2026,12,15));
 const {reports,books}=await X.inspectClashPerkFiles([file(buffer,Date.UTC(2026,11,17,10))]);
 assert.equal(reports[0].exportedAt,"2026-12-15","proven by the ZIP entries");
 assert.equal(reports[0].fileDate,"2026-12-17","weak browser hint, kept apart");
 assert.equal(books[0].workbook.exportedAt,"2026-12-15");
 const unproven=await X.inspectClashPerkFiles([file(zip({...Object.fromEntries([["x","y"]])},dos(2026,12,15)),1)]).catch(()=>null);
 assert.equal(unproven,null,"a non-workbook is refused, never given a date");
});

test("bounds: not in the future, not before the oldest proven date, real calendar days only",()=>{
 const b=E.exportDateBounds({now:NOW,wars:[{started_at:"2026-01-26T10:00:00Z"},{started_at:"2026-06-01T10:00:00Z"}]});
 assert.deepEqual([b.min,b.max],["2026-01-26","2026-12-18"]);
 assert.equal(E.validateExportDate("2026-12-18",b),null);
 assert.equal(E.validateExportDate("2026-01-26",b),null);
 assert.match(E.validateExportDate("2026-12-19",b),/Zukunft/);
 assert.match(E.validateExportDate("2026-01-25",b),/ältesten belegten Datum/);
 for(const bad of ["","2026-02-31","18.12.2026","2026-13-01",null,undefined,"2026-12-18T00:00"])
  assert.match(E.validateExportDate(bad,b),/gültiges Datum/);
 assert.equal(E.exportDateBounds({now:NOW}).min,"2020-01-01");
});

const MEMBER_HEAD="NAME|TAG|Discord|Username|ID|CLAN|ROLE|Trophies|League Tier|War Preference|Town-Hall|Rushed %|Lab Upgrades Done|Hero Upgrades Done|Gold Grab".split("|");
const TAGS=["#8PYL","#9PYL","#QPYL","#2PYL"];
const mrow=(tag,name)=>["A",tag,"d","u",1,name,"Mem",1200,"Gold","out",15,0,90,80,1234];
const members=rows=>[{name:"All Members",rows:[MEMBER_HEAD,...rows]},
 {name:"Units",rows:[["NAME","TAG","Town-Hall","Rushed %"],...rows.map(r=>["A",r[1],15,0])]},
 {name:"Equipment",rows:[["NAME","TAG","Town-Hall"],...rows.map(r=>["A",r[1],15])]}];
async function run(book,identity,exportedAt){
 if(exportedAt)Object.defineProperty(book,"exportedAt",{value:exportedAt});
 const {extra,skipped}=E.classifyBooks([{workbook:book,index:0}],clan,{automatic:true});
 return E.collectAutomaticEvidence({wars:[],attacks:[],missed:[],events:[]},extra,clan,{now:NOW,skipped,identity});
}
const identity=(known,dates=[],bounds)=>({names:["United Fighters"],knownTags:new Set(known),accepted:new Set(),
 dates:new Map(dates),fileDates:new Map([[0,"2026-12-17"]]),bounds});

test("without a date nothing is stored; the request carries the proven suggestion, the weak hint and the bounds",async()=>{
 const r=await run(members([mrow(TAGS[0],"United Fighters"),mrow(TAGS[1],"United Fighters")]),identity([TAGS[0],TAGS[1]]),"2026-12-15");
 assert.equal(r.facts.length,0);
 const need=r.skipped[0].needsDate;
 assert.equal(need.suggested,"2026-12-15");assert.equal(need.fileDate,"2026-12-17");
 assert.equal(need.known,2);assert.equal(need.total,2);assert.equal(need.warn,null);
 assert.equal(need.bounds.max,"2026-12-18");
 const none=await run(members([mrow(TAGS[0],"United Fighters")]),identity([TAGS[0]]));
 assert.equal(none.skipped[0].needsDate.suggested,null,"no proof, no pre-filled value");
});

test("a chosen date becomes the scope; only known players are stored; strangers stay unknown",async()=>{
 const rows=[mrow(TAGS[0],"United Fighters"),mrow(TAGS[1],"United Fighters"),mrow(TAGS[2],"Elsewhere"),mrow(TAGS[3],"Elsewhere")];
 const r=await run(members(rows),identity([TAGS[0],TAGS[1],TAGS[2]],[[0,"2026-12-15"]]));
 assert.equal(r.skipped.length,0,JSON.stringify(r.skipped));
 assert.deepEqual(r.facts.map(f=>f.subject).sort(),[TAGS[0],TAGS[1],TAGS[2]].sort());
 assert.ok(r.facts.every(f=>f.kind==="member"&&f.scope==="2026-12-15"));
 assert.ok(!JSON.stringify(r.facts).includes(TAGS[3]));
 assert.match(r.notes.join("\n"),/3 von 4 Spielern bekannt/);
});

test("implausible dates are refused with a reason: future, before the oldest proven date, invalid",async()=>{
 const bounds={min:"2026-01-26",max:"2026-12-18"};
 for(const [date,pattern] of [["2026-12-19",/Zukunft/],["2026-01-01",/ältesten belegten Datum/],["2026-02-30",/gültiges Datum/]]){
  const r=await run(members([mrow(TAGS[0],"United Fighters")]),identity([TAGS[0]],[[0,date]],bounds));
  assert.equal(r.facts.length,0);assert.match(r.skipped[0].reason,pattern);assert.equal(r.skipped[0].needsDate,undefined);
 }
});

test("no overlap with known members is refused even with a date; weak name match is flagged inside the date request",async()=>{
 const none=await run(members([mrow(TAGS[0],"United Fighters")]),identity([TAGS[3]],[[0,"2026-12-15"]]));
 assert.equal(none.facts.length,0);assert.match(none.skipped[0].reason,/Keine Überschneidung/);
 const weak=await run(members([mrow(TAGS[0],"Other"),mrow(TAGS[1],"Other"),mrow(TAGS[2],"Other")]),identity([TAGS[0]]));
 assert.match(weak.skipped[0].needsDate.warn,/Clan-Name im Export passt nicht|Nur 1 von 3/);
});

// ---- the integrated panel (no browser prompt, no free text format) ----
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
test("panel: a real date control with min/max, source hint, and a confirm button that stays disabled without a valid date",()=>{
 const panel=/<div class="inline-action-panel" id="inlineActionPanel"[\s\S]*?<div class="inline-action-buttons" id="inlineActionButtons"><\/div>\s*<\/div>/.exec(html)[0];
 const functions=html.slice(html.indexOf("let inlineActionResolve=null"),html.indexOf("function askInlineAction"));
 const ask=/function askInlineAction\([\s\S]*?\n/.exec(html.slice(html.indexOf("function askInlineAction")))[0];
 const dom=new JSDOM("<body><div id=inlineActionBackdrop></div>"+panel+"</body>",{runScripts:"outside-only"});
 dom.window.requestAnimationFrame=cb=>cb();
 dom.window.eval(functions+ask+";window.ask=askInlineAction;");
 const d=dom.window.document,input=d.getElementById("inlineActionDate");
 assert.equal(input.type,"date");
 const pending=dom.window.ask({title:"Exportdatum bestätigen",message:"m",
  dateField:{label:"Exportdatum",value:"",min:"2026-01-26",max:"2026-12-18",hint:"Kein Datum in der Datei."},
  buttons:[{value:"accept",text:"Übernehmen",primary:true,requiresDate:true},{value:"cancel",text:"Abbrechen"}]});
 const accept=d.querySelector("#inlineActionButtons .primary");
 assert.equal(d.getElementById("inlineActionDateWrap").classList.contains("hidden"),false);
 assert.equal(d.getElementById("inlineActionDateHint").textContent,"Kein Datum in der Datei.");
 assert.equal(input.min,"2026-01-26");assert.equal(input.max,"2026-12-18");
 assert.equal(accept.disabled,true,"no date, no confirmation");
 input.value="2026-12-19";input.dispatchEvent(new dom.window.Event("input"));
 assert.equal(accept.disabled,true,"future date is blocked by the control");
 input.value="2026-12-15";input.dispatchEvent(new dom.window.Event("input"));
 assert.equal(accept.disabled,false);
 accept.click();
 return pending.then(answer=>{
  assert.deepEqual({...answer},{value:"accept",input:"",date:"2026-12-15"});
  // a following ordinary dialog shows no date field
  const second=dom.window.ask({title:"x",message:"y"});
  assert.equal(d.getElementById("inlineActionDateWrap").classList.contains("hidden"),true);
  d.querySelector("#inlineActionButtons .btn:last-child").click();return second;
 });
});

test("browser flow asks inside the app panel before the preview, never via prompt, and re-validates the answer",()=>{
 const src=fs.readFileSync(path.join(root,"cwl-stats.mjs"),"utf8");
 const ask=src.indexOf("Exportdatum bestätigen"),validate=src.indexOf("validateExportDate(answer.date,range)"),preview=src.indexOf("await prepare(plan)");
 assert.ok(ask>0&&ask<validate&&validate<preview);
 assert.doesNotMatch(src.slice(src.indexOf("async function importClashPerkFiles"),src.indexOf("async function importSelectedFiles")),/\bprompt\(|window\.prompt|JJJJ/);
 assert.match(src,/requiresDate:true/);
 assert.match(src,/fileDates:new Map\(reports/);
});
