// Feed the deployed parser real synthetic XLSX bytes. No network writes.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
module.exports=async page=>{
 const zip=path.join(__dirname,"Aurora.zip");
 const names=execFileSync("unzip",["-Z1",zip],{encoding:"utf8"}).trim().split("\n").sort();
 assert.equal(names.length,11);
 assert.ok(names.every(n=>/^\d\d-[\w-]+\.xlsx$/.test(n)));
 await page.evaluate(()=>{
  const el=document.createElement("input");el.type="file";el.multiple=true;el.id="test-input";document.body.appendChild(el);
 });
 await page.setInputFiles("#test-input",names.map(name=>({name,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:execFileSync("unzip",["-p",zip,name])})));
 const payload=await page.evaluate(async()=>{
  const x=await import("./cwl-clashperk-xlsx.mjs"),e=await import("./cwl-clashperk-evidence.mjs"),db=await import("./cwl-clashperk-import-db.mjs");
  const clan="#000002",files=[...document.querySelector("#test-input").files];
  const {books}=await x.inspectClashPerkFiles([...files,files[0]]);
  if(books.length!==11)throw Error("Duplicate file");
  const {history,extra}=e.classifyBooks(books,clan);
  const parsed=x.parseClashPerkSheets(history,clan);
  const {facts}=e.collectEvidence(parsed,extra,clan,{scopeFor:i=>["war","last"].includes(i.kind)?"2024-01-01/2024-02-01/alle":"2024-01-15"});
  const plan=db.planClashPerkMerge(parsed,[]);
  let result;
  await db.previewClashPerkEvidence({rpc:async(_,args)=>{
   result=args.p_payload;
   return {data:{revision:"local",added:facts.length,enriched:0,identical:0,conflicts:0}};
  }},null,clan,{...plan,facts});
  return result;
 });
 assert.deepEqual([payload.wars.length,payload.attacks.length,payload.missed.length,payload.facts.length],[8,8,2,45]);
 assert.equal(payload.facts.filter(f=>f.kind==="hit"&&!f.data.home).length,7);
 assert.equal(payload.facts.filter(f=>f.kind==="round").length,7);
 assert.equal(payload.facts.find(f=>f.kind==="season").data.received,undefined);
 console.log("11 workbooks + duplicate, 8 wars, 45 facts");
 return payload;
};
