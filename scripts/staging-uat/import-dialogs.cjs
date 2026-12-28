"use strict";
// Browser helpers for the ClashPerk import UAT. They drive the REAL dialogs of the app in order:
//   [Clan-Zuordnung unsicher] -> [Exportdatum bestätigen] -> preview (confirm) -> result in #statsFeedback.
// Only the final preview button writes. The two decision dialogs never write by themselves.
// Kept free of credentials and network code so it can be tested against a local page (tests/staging-uat-dialogs.test.cjs).
const assert=require("node:assert/strict");

const WEAK=/^Clan-Zuordnung unsicher$/,DATE=/^Exportdatum bestätigen$/;
// Buttons of the final preview. "Trotzdem übernehmen" and "Mit diesem Datum übernehmen" belong to the decision dialogs.
const ACCEPT=/^(Geprüfte (Kriege|Belege) übernehmen|Fehlangriffe ergänzen|Ohne neue Teilkriege|Mit Teilkriegen übernehmen|Importieren)$/;
const CANCEL=/^Abbrechen$/;
const CHOICE={
 weak:{accept:/^Trotzdem übernehmen$/,without:/^Ohne diese Dateien$/,cancel:CANCEL},
 date:{accept:/^Mit diesem Datum übernehmen$/,without:/^Ohne diese Datei$/,cancel:CANCEL}
};
const short=s=>String(s||"").replace(/\s+/g," ").slice(0,260);
const panelOf=page=>page.locator("#inlineActionPanel[open], #inlineActionPanel.open").first();
async function buttonsOf(panel){return (await panel.locator("button").allInnerTexts()).map(t=>t.trim()).filter(Boolean)}
const feedbackOf=page=>page.locator("#statsFeedback").innerText();
async function settle(page,ms=120000){
 await page.waitForFunction(()=>!document.getElementById("statsImportButton").disabled,null,{timeout:ms});
}
async function press(page,pattern){
 const panel=panelOf(page);
 const label=(await buttonsOf(panel)).find(t=>pattern.test(t));
 assert.ok(label,"expected button "+pattern+" not found in "+JSON.stringify(await buttonsOf(panel)));
 await panel.getByRole("button",{name:label,exact:true}).last().click();
 return label;
}
// After a decision the import keeps running (button stays disabled) until the next dialog opens or the import ends.
function waitNext(page,previousTitle,timeout){
 return page.waitForFunction(prev=>{
  const p=document.getElementById("inlineActionPanel"),open=!!p&&p.classList.contains("open");
  const title=(document.getElementById("inlineActionTitle")?.textContent||"").trim();
  if(open&&title!==prev)return "dialog";
  if(!open&&!document.getElementById("statsImportButton").disabled)return "settled";
  return false;
 },previousTitle,{timeout}).then(h=>h.jsonValue(),()=>"timeout");
}
// Select files and walk through the decision dialogs with the given choices ("accept" | "without" | "cancel").
// Returns the final dialog (usually the preview) or {panel:false} when the import ended without one.
async function select(page,set,choice={}){
 const decide={weak:"accept",date:"accept",dateValue:null,...choice};
 await page.locator("#statsImportFile").setInputFiles(set);
 const first=await panelOf(page).waitFor({state:"visible",timeout:90000}).then(()=>true,()=>false);
 if(!first){await settle(page);return {panel:false,stages:[],preview:"",buttons:[],feedback:await feedbackOf(page)}}
 const stages=[];
 for(let step=0;step<6;step++){
  const panel=panelOf(page);
  const title=(await panel.locator("#inlineActionTitle").innerText()).trim();
  const buttons=await buttonsOf(panel);
  const text=(await panel.innerText()).replace(/\s+/g," ");
  const kind=WEAK.test(title)?"weak":DATE.test(title)?"date":null;
  if(!kind)return {panel:true,title,stages,preview:text,buttons,feedback:""};
  const stage={title,buttons,text};
  if(kind==="date"){
   const input=panel.locator("#inlineActionDate");
   stage.dateValue=await input.inputValue();stage.min=await input.getAttribute("min");stage.max=await input.getAttribute("max");
   stage.hint=(await panel.locator("#inlineActionDateHint").innerText()).trim();
   if(decide.dateValue)await input.fill(decide.dateValue);
  }
  stages.push(stage);
  await press(page,CHOICE[kind][decide[kind]]);
  const next=await waitNext(page,title,120000);
  if(next!=="dialog"){await settle(page);return {panel:false,stages,preview:"",buttons:[],feedback:await feedbackOf(page)}}
 }
 throw Error("more dialogs than expected: "+JSON.stringify(stages.map(s=>s.title)));
}
// The server's own count of what a selection would still add, read from the preview ("Zusätzliche Belege · A neu · E ergänzbar · I identisch").
// It is computed by the database under the signed-in role, so it shows what is REALLY stored. Never writes (cancels).
async function evidenceCounts(page,set,choice){
 const sel=await select(page,set,choice);
 assert.ok(sel.panel,"no preview for evidence count: "+sel.feedback);
 const m=/Zusätzliche Belege · (\d+) neu · (\d+) ergänzbar · (\d+) identisch/.exec(sel.preview);
 assert.ok(m,"no evidence line in preview: "+short(sel.preview));
 const close=sel.buttons.find(t=>CANCEL.test(t))||sel.buttons.find(t=>/Schließen|^OK$|Verstanden/.test(t));
 assert.ok(close,"cannot close preview: "+JSON.stringify(sel.buttons));
 await press(page,new RegExp("^"+close+"$"));await settle(page);
 return {added:+m[1],enriched:+m[2],identical:+m[3]};
}
// Full delivery that MUST be accepted; decisions default to "accept" (conscious confirmation of the dialogs).
// A successful import always ends with the read-back verdict "Gespeichert und geprüft".
async function importAccepted(page,set,expectPreview,{choice={},verified=true}={}){
 const sel=await select(page,set,choice);
 assert.ok(sel.panel,"no preview shown: "+sel.feedback);
 if(expectPreview)assert.match(sel.preview,expectPreview,"preview: "+short(sel.preview));
 const label=await press(page,ACCEPT);
 await settle(page);
 const fb=await feedbackOf(page);
 assert.match(fb,/✓/,"success feedback expected, got: "+short(fb));
 if(verified)assert.match(fb,/Gespeichert und geprüft: /,"read-back verdict expected, got: "+short(fb));
 assert.doesNotMatch(fb,/Rückprüfung weicht ab|nicht gelesen werden/,"read-back must not report a mismatch: "+short(fb));
 return {preview:sel.preview,accepted:label,feedback:fb,stages:sel.stages};
}
// A delivery that must change nothing: either an info-only panel (no accept button) or no dialog at all.
async function importNoChange(page,set,expectPreview,{choice={}}={}){
 const sel=await select(page,set,choice);
 if(sel.panel){
  assert.equal(sel.buttons.some(t=>ACCEPT.test(t)),false,"unexpected accept button: "+JSON.stringify(sel.buttons));
  if(expectPreview)assert.match(sel.preview,expectPreview,"preview: "+short(sel.preview));
  const close=sel.buttons.find(t=>/Schließen|^OK$|Verstanden|Abbrechen/.test(t));
  assert.ok(close,"no way to close the info panel");
  await panelOf(page).getByRole("button",{name:close,exact:true}).last().click();
  await settle(page);
 }
 return {preview:sel.preview,feedback:await feedbackOf(page),stages:sel.stages};
}
module.exports={WEAK,DATE,ACCEPT,CANCEL,short,panelOf,buttonsOf,feedbackOf,settle,press,select,evidenceCounts,importAccepted,importNoChange};
