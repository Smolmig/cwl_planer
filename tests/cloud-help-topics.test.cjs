"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright"),{JSDOM}=require("jsdom");
const root=path.resolve(__dirname,".."),app=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8"),html=app.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"");
test("Help groups preserve detailed guidance, correct obsolete paths and distinguish live beta from tracking",()=>{
 const d=new JSDOM(html).window.document,help=d.getElementById("view-help"),text=help.textContent;
 assert.equal(help.querySelectorAll(".help-topic").length,11);
 assert.equal(help.querySelectorAll(".help-item").length,33);
 const headings=[...help.querySelectorAll(".help-item > b,.help-item > p > b")].map(x=>x.textContent);
 assert.equal(headings.filter(x=>x==="Mitglieder und Leistungsanzeige").length,1);
 assert.equal(headings.filter(x=>x==="Kriegstag direkt bedienen").length,1);
 assert.match(help.querySelector("#helpTopic-members").textContent,/Basis: RH18 \+ 19/);
 assert.match(help.querySelector("#helpTopic-members").textContent,/CWL-Form \(letzte abgeschlossene Liga\)/);
 assert.match(help.querySelector("#helpTopic-planning").textContent,/Im laufenden Krieg stehen offene Angriffe zuerst/);
 assert.equal(help.querySelectorAll("#cloudPortableHelp").length,1);
 assert.ok(help.querySelector(".help-steps").compareDocumentPosition(help.querySelector(".help-topics"))&4);
 assert.doesNotMatch(text,/Es gibt noch keinen automatischen Strategiemodus|CWL-Regeln & Grunddaten“ lässt sich das ausschalten|Über das Wolkensymbol/);
 assert.match(text,/serverseitigen strategischen Planung/);
 assert.match(text,/Ranked, Raid und Clanspiele sind noch keine freigegebenen/);
 assert.match(text,/geprüfte, leere Ersatzclans/);
 assert.match(text,/keine offizielle Ziehung/);
 assert.ok([...help.querySelectorAll(".help-topic")].every(x=>!x.open&&x.querySelector(":scope > summary")));
});
test("Help topic disclosure keyboard and responsive typography, cloud/guest visibility, 200 percent equivalent reflow",{timeout:120000},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const width of [320,390,430,683,1366,1440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   try{
    await page.setContent(html,{waitUntil:"domcontentloaded"});
    await page.evaluate(()=>{document.querySelectorAll(".view.active").forEach(x=>x.classList.remove("active"));document.getElementById("view-help").classList.add("active");document.body.classList.add("cloud-mode");document.getElementById("cloudHelpSection").hidden=false});
    for(const theme of ["arena","dark","light","cyber","cyberlight"]){
     await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
     const topic=page.locator("#helpTopic-members"),summary=topic.locator("summary");
     await summary.focus();await page.keyboard.press("Enter");
     assert.equal(await topic.evaluate(x=>x.open),true);
     const metrics=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,targets:[...document.querySelectorAll("#view-help .help-topic>summary")].map(x=>x.getBoundingClientRect().height),font:parseFloat(getComputedStyle(document.querySelector("#helpTopic-members .help-item div")).fontSize)}));
     assert.ok(metrics.scroll<=width+3,JSON.stringify({width,theme,metrics}));assert.ok(metrics.targets.every(x=>x>=44));assert.ok(metrics.font>=14);
     if(theme==="arena"||theme==="light"){fs.mkdirSync(path.join(root,"ux-screenshots"),{recursive:true});await page.screenshot({path:path.join(root,"ux-screenshots","help-topics-"+theme+"-"+width+".png")})}
     await summary.focus();await page.keyboard.press("Enter");assert.equal(await topic.evaluate(x=>x.open),false);
    }
    await page.evaluate(()=>{document.getElementById("cloudHelpSection").hidden=true;document.body.classList.remove("cloud-mode")});
    assert.equal(await page.locator("#cloudHelpSection").isVisible(),false);
    assert.equal(await page.locator("#helpTopic-members > summary").isVisible(),true);
   }finally{await page.close()}
  }
 }finally{await browser.close()}
});

test("Backup labels accurately disclose v1 coverage in static and translated UI",async()=>{
 const {portableBackupText}=await import("../cloud-portable-backup-ui.mjs");
 const {PORTABLE_CLOUD_TABLES}=await import("../cloud-portable-backup-core.mjs");
 const d=new JSDOM(html).window.document;
 assert.equal(PORTABLE_CLOUD_TABLES.length,17);
 assert.ok(!PORTABLE_CLOUD_TABLES.some(t=>t.name==="cwl_goldpass_raffles"));
 assert.match(d.getElementById("cloudPortableDisclaimer").textContent,/Goldpass-Verlosungen sind nicht enthalten/);
 assert.match(d.getElementById("cloudPortableHelp").textContent,/Goldpass-Verlosungen sind nicht enthalten/);
 assert.match(portableBackupText("de").disclaimer,/Goldpass-Verlosungen sind nicht enthalten/);
 assert.match(portableBackupText("en").disclaimer,/Goldpass raffles are not included/);
 assert.equal(portableBackupText("de").title,"Cloud-Backup");
 assert.equal(portableBackupText("en").title,"Cloud backup");
});
