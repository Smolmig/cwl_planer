"use strict";
// External authenticated UAT against the single GitHub TEST site only.
// Synthetic Aurora export set, isolated Test-Supabase. Never run against LIVE.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium,webkit}=require("playwright");
const assert=require("node:assert/strict");
const ORIGIN="https://cwl-planer-test.github.io";
const API="https://pstthfgrkoklqstyftnx.supabase.co";
const logins={owner:process.env.UAT_OWNER,vize:process.env.UAT_VIZE,beobachter:process.env.UAT_BEOBACHTER,"owner-b":process.env.UAT_OWNER_B};
for(const v of Object.values(logins))if(v)console.log("::add-mask::"+v);
const expected=process.env.EXPECTED_APP;
assert.match(expected||"",/^[a-f0-9]{40}$/);
for(const l of ["owner","vize","beobachter","owner-b"])assert.ok(logins[l],"Missing login "+l);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"aurora-"));
execFileSync("unzip",["-q",path.join(__dirname,"Aurora.zip"),"-d",dir]);
const files=fs.readdirSync(dir).filter(f=>f.endsWith(".xlsx")).sort().map(f=>path.join(dir,f));
assert.equal(files.length,11);
const report=[];
const log=(...a)=>{console.log(...a);report.push(a.join(" "))};

async function session(request,key,login){
 const r=await request.post(API+"/auth/v1/token?grant_type=password",{
  headers:{apikey:key,"Content-Type":"application/json"},
  data:{email:login+"@cwl.example.invalid",password:logins[login]}});
 assert.equal(r.status(),200,"Login "+login);
 const s=await r.json();
 s.expires_at=Math.floor(Date.now()/1000)+s.expires_in;
 return s;
}
async function open(browser,request,key,login){
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const s=await session(request,key,login);
 await context.addInitScript(([k,v])=>{if(location.origin==="https://cwl-planer-test.github.io")localStorage.setItem(k,v)},["cwl-staging-auth-v1",JSON.stringify(s)]);
 const page=await context.newPage();
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 page.net=[];const pend=new Map();
 page.on("request",r=>{if(r.url().startsWith(API))pend.set(r,Date.now())});
 page.on("requestfailed",r=>{pend.delete(r);if(r.url().startsWith(API))page.net.push("FAIL "+r.method()+" "+r.url().slice(API.length,API.length+80)+" "+r.failure()?.errorText)});
 page.on("response",r=>{if(r.url().startsWith(API)){pend.delete(r.request());page.net.push(r.status()+" "+r.request().method()+" "+r.url().slice(API.length,API.length+80))}});
 page.on("console",m=>{if(["error","warning"].includes(m.type()))page.net.push("console."+m.type()+" "+m.text().slice(0,200))});
 page.pending=()=>[...pend.keys()].map(r=>r.method()+" "+r.url().slice(API.length,API.length+80));
 await page.goto(ORIGIN+"/cloud-app.html",{waitUntil:"load"});
 await page.locator("#statsNav:not([hidden])").waitFor({timeout:30000});
 await page.locator("#statsNav").click();
 await page.locator("#statsImportEntry").waitFor({state:"attached",timeout:15000});
 return {context,page,errors};
}
const feedback=p=>p.locator("#statsFeedback").innerText();
async function settle(page){
 await page.waitForFunction(()=>!document.getElementById("statsImportButton").disabled,null,{timeout:60000}).catch(async e=>{
  throw Error("settle: net="+JSON.stringify(page.net.slice(-25))+" pending="+JSON.stringify(page.pending())+" "+JSON.stringify(await page.evaluate(()=>({fb:document.getElementById("statsFeedback")?.textContent,
   btns:[...document.querySelectorAll("button")].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(b).visibility!=="hidden"}).map(b=>b.textContent.trim()).filter(Boolean).slice(0,40),lines:document.body.innerText.split("\n").filter(l=>/Beleg|übernehm|Abbrech|Datei|Vorschau|abgleich|Konflikt/i.test(l)).slice(0,30),fixed:[...document.querySelectorAll("body *")].filter(e=>getComputedStyle(e).position==="fixed"&&e.getBoundingClientRect().width>0&&e.innerText).map(e=>e.id+"."+e.className+": "+e.innerText.slice(0,200)).slice(0,10)}))))});
}
async function importAll(page,{confirm,set=files}){
 await page.locator("#statsImportFile").setInputFiles(set);
 const panel=page.locator("#inlineActionPanel[open], #inlineActionPanel.open").first();
 const shown=await panel.waitFor({state:"visible",timeout:150000}).then(()=>true,()=>false);
 let preview=null,choice=null;
 if(shown){
  preview=(await panel.innerText()).replace(/\s+/g," ");
  const buttons=(await panel.locator("button").allInnerTexts()).map(t=>t.trim()).filter(Boolean);
  const accept=buttons.find(t=>/übernehmen|ergänzen|^Importieren$/.test(t));
  const cancel=buttons.find(t=>/Abbrechen|Schließen|^OK$|Verstanden/.test(t));
  choice=(confirm&&accept)?accept:(cancel||buttons[0]);
  preview+=" || Schaltflächen: "+buttons.join(" | ")+" || gewählt: "+choice;
  await panel.getByRole("button",{name:choice,exact:true}).last().click();
 }
 await settle(page);
 return {preview,feedback:await feedback(page)};
}
(async()=>{
 const sync=await (await fetch(ORIGIN+"/cloud-sync.mjs")).text();
 const key=sync.match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
 const build=await (await fetch(ORIGIN+"/stand.json")).json();
 assert.equal(build.app,expected,"Deployed app SHA");
 log("App",build.app,"Schema",build.stagingSchema);
 for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
  const browser=await type.launch();
  try{
   const request=(await browser.newContext()).request;
   // 1 Roles
   for(const [login,canImport] of [["owner",true],["vize",true],["beobachter",false],["owner-b",true]]){
    const {context,page,errors}=await open(browser,request,key,login);
    if(canImport)await page.locator("#statsImportButton").waitFor({state:"visible",timeout:20000}).catch(()=>{});
    else await page.waitForTimeout(4000);
    const visible=await page.locator("#statsImportButton").isVisible();
    if(visible!==canImport)log("DIAG",login,JSON.stringify(await page.evaluate(()=>({
     nav:document.getElementById("statsNav")?.hidden,fb:document.getElementById("statsFeedback")?.textContent,
     clan:document.getElementById("cloudClanSelect")?.value,hdr:document.getElementById("statsHeaderDescription")?.textContent,
     entryHidden:document.getElementById("statsImportEntry")?.hidden,btnHidden:document.getElementById("statsImportButton")?.hidden,
     body:document.body.className,view:document.querySelector(".view.active")?.id,
     text:document.getElementById("view-stats")?.innerText.slice(0,400)}))));
    assert.equal(visible,canImport,name+" "+login+" import button");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"no overflow");
    assert.deepEqual(errors,[],name+" "+login+" page errors");
    log(name,"Rolle",login,"Importknopf",visible?"sichtbar":"verborgen","OK");
    await context.close();
   }
   // 2 Abort writes nothing, 3 import, 4 repeat = dedupe
   const {context,page,errors}=await open(browser,request,key,"owner");
   if(name==="chromium"){
    // Split delivery: war/CWL details first, supplementary exports separately, then everything again.
    const a=await importAll(page,{confirm:true,set:files.slice(0,3)});
    log(name,"Split 1 (CW, CWL, Missed):",JSON.stringify(a.feedback.slice(0,200)));
    const b=await importAll(page,{confirm:true,set:files.slice(3)});
    log(name,"Split 2 (War/CWL Stats, Season, Members, Capital, Raids, Last):",JSON.stringify(b.feedback.slice(0,200)));
    assert.doesNotMatch(b.preview||"",/CWL-Runde nicht eindeutig/,"CWL Stats must resolve to the stored CWL group");
    log(name,"Split 2 Vorschau:",JSON.stringify((b.preview||"").slice(0,900)));
    const c=await importAll(page,{confirm:true,set:[...files].reverse()});
    log(name,"Split 3 (alles, umgekehrt):",JSON.stringify(c.feedback.slice(0,200)));
    assert.match(c.feedback,/übernommen/,"remaining supplementary data is added once the CWL attack log is selected together");
    const d=await importAll(page,{confirm:true,set:files});
    log(name,"Split 4 (alles erneut):",JSON.stringify(d.feedback.slice(0,200)));
    assert.match(d.feedback,/Keine neuen|bereits/i,"converged state must be identical");
   }
   const aborted=await importAll(page,{confirm:false});
   log(name,"Abbruch:",JSON.stringify(aborted.feedback.slice(0,200)));
   log(name,"Abbruch-Vorschau:",JSON.stringify((aborted.preview||"").slice(0,900)));
   const first=await importAll(page,{confirm:true});
   log(name,"Vorschau:",JSON.stringify((first.preview||"").slice(0,900)));
   log(name,"Import:",JSON.stringify(first.feedback.slice(0,300)));
   const second=await importAll(page,{confirm:true});
   log(name,"Wiederholung:",JSON.stringify(second.feedback.slice(0,300)));
   assert.match(second.feedback,/bereits|keine neuen|Keine neuen|unverändert/i,"repeat must not add rows");
   assert.deepEqual(errors,[],name+" owner page errors");
   await context.close();
   // 5 viewer upload attempt
   const v=await open(browser,request,key,"beobachter");
   await v.page.locator("#statsImportFile").setInputFiles(files).catch(()=>{});
   await v.page.waitForTimeout(2000);
   const vf=await feedback(v.page);
   log(name,"Beobachter-Uploadversuch:",JSON.stringify(vf.slice(0,200)));
   await v.context.close();
  }finally{await browser.close()}
 }
 fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","## Authenticated staging UAT\n```\n"+report.join("\n")+"\n```\n",{flag:"a"});
})().catch(e=>{console.error("FAILED:",e.message);fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","\nFAILED: "+e.message+"\n```\n"+report.join("\n")+"\n```\n");process.exitCode=1});
