"use strict";
// The UAT driver (scripts/staging-uat/import-dialogs.cjs) is exercised against the REAL dialog code of cloud-app.html
// (askInlineAction), with a scripted stand-in for the import that opens the same three dialogs in the same order and
// with the same titles and button texts as cwl-stats.mjs. Proves the driver handles every decision, not the product data.
const {test,before,after}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const D=require("../scripts/staging-uat/import-dialogs.cjs");
const src=fs.readFileSync(path.join(root,"cwl-stats.mjs"),"utf8");
let realValidate;

let browser,page;
before(async()=>{
 // The stand-in uses the REAL validator of the product, never a re-implementation.
 const {validateExportDate}=await import(require("node:url").pathToFileURL(path.join(root,"cwl-clashperk-evidence.mjs")).href);
 realValidate=validateExportDate.toString();
 browser=await chromium.launch();
 const context=await browser.newContext({viewport:{width:390,height:844}});
 page=await context.newPage();
 await page.route(/^https?:\/\//,r=>r.abort());
 await page.goto("file://"+path.join(root,"cloud-app.html"),{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>typeof askInlineAction==="function");
 await page.evaluate(src=>{
  window.__validate=new Function("return "+src)();
  // Replace the real import wiring by a scripted flow with identical dialogs.
  const input=document.getElementById("statsImportFile"),clone=input.cloneNode(true);input.replaceWith(clone);
  const button=document.getElementById("statsImportButton");button.hidden=false;
  const feedback=document.getElementById("statsFeedback");
  window.__plan={weak:true,date:true,evidence:"Zusätzliche Belege · 1 neu · 0 ergänzbar · 0 identisch"};
  clone.addEventListener("change",async()=>{
   button.disabled=true;
   try{
    const p=window.__plan;
    if(p.weak){
     const r=await askInlineAction({title:"Clan-Zuordnung unsicher",message:"Saison · Der Export nennt keinen Clan-Namen (1 von 1 Spielern sind bekannt).",
      buttons:[{value:"without",text:"Ohne diese Dateien",primary:true},{value:"accept",text:"Trotzdem übernehmen"},{value:"cancel",text:"Abbrechen"}]});
     if(r.value==="cancel"){feedback.textContent="Import abgebrochen. Es wurden keine Daten verändert.";return}
     if(r.value==="without"&&!p.date){
      await askInlineAction({title:"ClashPerk-Exporte prüfen",message:"Keine eindeutig zuordenbaren Daten.",buttons:[{value:"cancel",text:"Schließen",primary:true}]});
      return;
     }
    }
    if(p.date){
     const r=await askInlineAction({title:"Exportdatum bestätigen",message:"Mitglieder: Der Export enthält kein Datum.",
      dateField:{label:"Exportdatum",value:"2026-12-16",min:"2024-06-01",max:"2026-12-18",hint:"Aus der Datei gelesen (Erstellungsdatum der Excel-Datei). Bitte prüfen.",
       validate:v=>window.__validate(v,{min:"2024-06-01",max:"2026-12-18"})},
      buttons:[{value:"accept",text:"Mit diesem Datum übernehmen",primary:true,requiresDate:true},{value:"without",text:"Ohne diese Datei"},{value:"cancel",text:"Abbrechen"}]});
     window.__chosen=r.date;
     if(r.value==="cancel"){feedback.textContent="Import abgebrochen. Es wurden keine Daten verändert.";return}
     if(r.value==="without"){
      await askInlineAction({title:"ClashPerk-Exporte prüfen",message:"Keine eindeutig zuordenbaren Daten.",buttons:[{value:"cancel",text:"Schließen",primary:true}]});
      return;
     }
    }
    await new Promise(r=>setTimeout(r,150));
    const ok=await askInlineAction({title:"ClashPerk-Historie prüfen",message:"Neue Kriege: 1\n"+p.evidence,
     buttons:[{value:"confirm",text:"Geprüfte Belege übernehmen",primary:true},{value:"cancel",text:"Abbrechen"}]});
    if(ok.value!=="confirm"){feedback.textContent="Import abgebrochen. Es wurden keine Daten verändert.";return}
    feedback.textContent="✓ 1 Belege übernommen. Gespeichert und geprüft: 1 Belege wurden aus der Datenbank zurückgelesen und stimmen mit den bestätigten Daten überein.";
   }finally{button.disabled=false}
  });
 },realValidate);
});
after(async()=>{await browser?.close()});
const FILE={name:"x.xlsx",mimeType:"application/octet-stream",buffer:Buffer.from("x")};
const plan=p=>page.evaluate(v=>{window.__plan=v;window.__chosen=null;document.getElementById("statsFeedback").textContent=""},p);

test("both decision dialogs are walked through with 'accept' and the import ends with the read-back verdict",async()=>{
 await plan({weak:true,date:true,evidence:"Zusätzliche Belege · 1 neu · 0 ergänzbar · 0 identisch"});
 const r=await D.importAccepted(page,FILE,/Zusätzliche Belege · 1 neu/);
 assert.deepEqual(r.stages.map(s=>s.title),["Clan-Zuordnung unsicher","Exportdatum bestätigen"]);
 assert.equal(r.stages[1].dateValue,"2026-12-16");assert.equal(r.stages[1].min,"2024-06-01");assert.match(r.stages[1].hint,/Aus der Datei gelesen/);
 assert.equal(r.accepted,"Geprüfte Belege übernehmen");
 assert.match(r.feedback,/Gespeichert und geprüft/);
});

test("the decision buttons are never mistaken for the final accept button",()=>{
 assert.equal(D.ACCEPT.test("Trotzdem übernehmen"),false);
 assert.equal(D.ACCEPT.test("Mit diesem Datum übernehmen"),false);
 for(const t of ["Geprüfte Kriege übernehmen","Geprüfte Belege übernehmen","Fehlangriffe ergänzen"])assert.equal(D.ACCEPT.test(t),true);
 // and the labels used by the product exist in cwl-stats.mjs
 for(const t of ["Clan-Zuordnung unsicher","Exportdatum bestätigen","Trotzdem übernehmen","Ohne diese Dateien","Ohne diese Datei","Mit diesem Datum übernehmen",
  "Geprüfte Belege übernehmen","Geprüfte Kriege übernehmen","Fehlangriffe ergänzen"])assert.ok(src.includes(t),"cwl-stats.mjs lost the label "+t);
});

test("Abbrechen in a decision dialog ends the import without a preview and says so",async()=>{
 for(const which of ["weak","date"]){
  await plan({weak:true,date:true,evidence:"x"});
  const r=await D.select(page,FILE,{[which]:"cancel"});
  assert.equal(r.panel,false);assert.match(r.feedback,/abgebrochen/);
  assert.equal(r.stages.at(-1).title,which==="weak"?"Clan-Zuordnung unsicher":"Exportdatum bestätigen");
 }
});

test("'Ohne diese Datei' leads to the info panel without any accept button; importNoChange closes it",async()=>{
 await plan({weak:false,date:true,evidence:"x"});
 const r=await D.importNoChange(page,FILE,/Keine eindeutig zuordenbaren Daten/,{choice:{date:"without"}});
 assert.equal(r.stages[0].title,"Exportdatum bestätigen");
 await plan({weak:true,date:false,evidence:"x"});
 const none=await D.importNoChange(page,FILE,null,{choice:{weak:"without"}});
 assert.equal(none.stages[0].title,"Clan-Zuordnung unsicher");
});

test("a chosen date is typed into the real date control; an invalid one keeps the button disabled",async()=>{
 await plan({weak:false,date:true,evidence:"Zusätzliche Belege · 1 neu · 0 ergänzbar · 0 identisch"});
 const r=await D.importAccepted(page,FILE,null,{choice:{dateValue:"2026-12-15"}});
 assert.equal(await page.evaluate(()=>window.__chosen),"2026-12-15");
 assert.ok(r.feedback);
 await plan({weak:false,date:true,evidence:"x"});
 await page.locator("#statsImportFile").setInputFiles(FILE);
 const panel=D.panelOf(page);await panel.waitFor({state:"visible"});
 const input=panel.locator("#inlineActionDate"),yes=panel.getByRole("button",{name:"Mit diesem Datum übernehmen",exact:true});
 const hint=panel.locator("#inlineActionDateHint");
 for(const [bad,reason] of [["",/Aus der Datei gelesen/],["2026-12-19",/Zukunft/],["2999-01-01",/gültiges Datum/],["2024-05-31",/ältesten belegten Datum/]]){
  await input.fill(bad);assert.equal(await yes.isDisabled(),true,"disabled for '"+bad+"'");
  assert.match(await hint.innerText(),reason,"the real validator's reason for '"+bad+"'");
 }
 assert.match(await panel.locator("#inlineActionDateHint").innerText(),/ältesten belegten Datum/);
 await input.fill("2026-12-17");assert.equal(await yes.isDisabled(),false);
 await D.press(page,D.CANCEL);await D.settle(page);
});

test("evidenceCounts reads the server's counts from the preview and always cancels (never writes)",async()=>{
 await plan({weak:false,date:false,evidence:"Zusätzliche Belege · 3 neu · 2 ergänzbar · 7 identisch"});
 assert.deepEqual(await D.evidenceCounts(page,FILE),{added:3,enriched:2,identical:7});
 assert.equal(await page.locator("#statsFeedback").innerText(),"Import abgebrochen. Es wurden keine Daten verändert.");
});
