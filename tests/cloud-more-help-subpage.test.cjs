"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const playwright=require("playwright");
// Der WebKit-Lauf in der CI setzt CWL_TEST_BROWSER=webkit.
const engine=process.env.CWL_TEST_BROWSER||"chromium";
const launch=()=>playwright[engine].launch({headless:true,args:engine==="chromium"?["--no-sandbox"]:[]});
const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");
const loadContent=()=>import(pathToFileURL(path.join(root,"cloud-help-content.mjs")).href);
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const staticHtml=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b(?![^>]*rel="stylesheet" href="\.\/)[^>]*>/gi,"");
const a=html.indexOf("function showPlannerView(view){");
const b=html.indexOf("// v1.5.1: reuse",a);
const c=html.indexOf('document.querySelector(".more-menu").addEventListener("click"',b);
const d=html.indexOf('document.getElementById("settingsOpen").onclick',c);
assert.ok(a>0&&b>a&&c>b&&d>c);
const script='function closeQuickClan(){}\n'+html.slice(a,b)+'\n'+html.slice(c,d)+
 '\ndocument.getElementById("helpClose").onclick=returnFromHelp;'+
 '\ndocument.getElementById("helpBtn").onclick=openHelpPage;';

const types={".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"};
// Ohne Netz: die Seite und ihre lokalen Module kommen aus dem Arbeitsverzeichnis.
async function openApp(browser,{width,height=900,theme="arena",classes=[],touch=false}){
 const page=await browser.newPage({viewport:{width,height},hasTouch:touch});
 await page.route("**/*",route=>{
  const url=new URL(route.request().url());
  if(url.host!=="app.test")return route.abort();
  const name=url.pathname.slice(1);
  if(!name)return route.fulfill({contentType:"text/html",body:staticHtml});
  const file=path.join(root,name);
  if(name.includes("..")||!fs.existsSync(file))return route.fulfill({status:404,body:""});
  route.fulfill({contentType:types[path.extname(file)]||"application/octet-stream",body:fs.readFileSync(file)});
 });
 await page.goto("http://app.test/",{waitUntil:"domcontentloaded"});
 await page.addScriptTag({content:script});
 await page.evaluate(([t,c])=>{document.documentElement.dataset.theme=t;document.body.classList.add(...c,"ready")},[theme,classes]);
 return page;
}
const openHelp=async page=>{
 await page.locator('.navbtn[data-view="more"]').click();
 await page.locator('[data-more-action="help"]').click();
 await page.locator("#helpSearch").waitFor();
};
const inViewport=locator=>locator.evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight});

test("More Help is an actual accessible view, not an overlay or a demo link",()=>{
 assert.match(html,/<section id="view-help" class="view more-subview" aria-labelledby="helpTitle">/);
 assert.match(html,/<button class="btn small" id="helpClose" type="button">Zurück zu Mehr/);
 assert.doesNotMatch(html,/id="helpModal"/);
 assert.doesNotMatch(html,/openModal\("helpModal"\)/);
 assert.doesNotMatch(html,/href="\.\/cwl-demo\.html"/);
 assert.match(html,/<div id="helpRoot"/);
});
test("Every contextual help link points to an existing topic",async()=>{
 const {topicById}=await loadContent();
 const ids=[...html.matchAll(/data-open-help="([^"]+)"/g)].map(m=>m[1]);
 assert.ok(ids.length>=6);
 assert.deepEqual(ids.filter(id=>!topicById(id)),[]);
});
test("More -> Help -> Back, header help and settings keep the correct navigation selected across viewport and themes",{timeout:120000},async()=>{
 const browser=await launch();
 try{
  for(const theme of ["dark","arena"]){
   for(const width of [320,390,768,1366]){
    const page=await openApp(browser,{width,theme});
    try{
     await page.locator('.navbtn[data-view="more"]').click();
     assert.equal(await page.locator("#view-more.active").count(),1);
     await page.locator('[data-more-action="help"]').click();
     assert.equal(await page.locator("#view-help.active").count(),1);
     assert.equal(await page.locator("#view-more.active").count(),0);
     assert.equal(await page.locator('.navbtn[data-view="more"].active').count(),1);
     assert.equal(await page.locator("#helpTitle").isVisible(),true);
     await page.locator("#helpSearch").waitFor();
     assert.equal(await page.evaluate(()=>document.body.classList.contains("modal-open")),false);
     const widths=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,
       helpRight:document.getElementById("view-help").getBoundingClientRect().right}));
     assert.ok(widths.document<=width+2,"Horizontal overflow: "+JSON.stringify({theme,width,...widths}));
     assert.ok(widths.helpRight<=width+2,"Help view extends outside viewport: "+JSON.stringify(widths));
     await page.locator("#helpClose").click();
     assert.equal(await page.locator("#view-more.active").count(),1);
     await page.locator('.navbtn[data-view="plan"]').click();
     await page.locator("#helpBtn").click();
     assert.equal(await page.locator("#view-help.active").count(),1);
     assert.equal(await page.locator('.navbtn[data-view="more"].active').count(),1);
     await page.locator("#helpClose").click();
     assert.equal(await page.locator("#view-plan.active").count(),1);
     assert.equal(await page.locator("#helpBtn").evaluate(e=>e===document.activeElement),true);
    }finally{await page.close()}
   }
  }
 }finally{await browser.close()}
});
test("Choosing a topic shows it at once; search, back and context links work on phone to ultrawide",{timeout:180000},async()=>{
 const browser=await launch();
 try{
  for(const [width,height,theme] of [[320,640,"arena"],[390,844,"dark"],[430,900,"light"],[768,1024,"arena"],[1366,800,"cyberpunk"],[2560,1200,"arena"]]){
   const page=await openApp(browser,{width,height,theme});
   const label=width+" "+theme;
   try{
    await openHelp(page);
    const heading=page.locator("#helpRoot .help-heading");
    const category=width<900?'.help-card[data-help-category="data"]':'.help-nav [data-help-category="data"]';
    await page.locator(category).click();
    assert.ok(await inViewport(heading),label+": category not visible");
    await page.locator('.help-content [data-help-topic="restore-cloud"]').click();
    assert.equal((await heading.innerText()).startsWith("Backup wiederherstellen"),true,label);
    assert.ok(await inViewport(heading),label+": topic not visible");
    const geom=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,
      font:parseFloat(getComputedStyle(document.querySelector("#helpRoot .help-article li")).fontSize)}));
    assert.ok(geom.overflow<=2,label+": overflow "+geom.overflow);
    assert.ok(geom.font>=12,label+": small copy");
    // Auch nach weiteren Sprüngen führt „Zurück“ in einem Schritt zur Hilfe-Startseite.
    for(let i=0;i<2;i++)await page.locator('.help-article [data-help-topic]').last().click();
    await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    const back=page.locator('.help-bar [data-help-back]');
    assert.ok(await inViewport(back),label+": back button scrolled away");
    if(width<900){
     // Die Zeile sieht oben und gescrollt gleich aus: bündig, gleiche Breite und Farbe, kein Sprung.
     const look=()=>page.evaluate(()=>{const bar=document.querySelector("#view-help .help-bar"),b=bar.getBoundingClientRect(),h=document.querySelector(".topbar");
      const head=h&&/sticky|fixed/.test(getComputedStyle(h).position)?h.getBoundingClientRect().height:0;
      return {gap:Math.round(b.top-head),left:Math.round(b.left),width:Math.round(b.width),color:getComputedStyle(bar).backgroundColor,view:document.documentElement.clientWidth,
       points:[2,innerWidth/2,innerWidth-3].map(x=>bar.contains(document.elementFromPoint(x,b.top+b.height/2)))}});
     await page.evaluate(()=>{document.body.style.paddingBottom="1000px";window.scrollTo(0,0)});
     const atTop=await look();
     await page.evaluate(()=>window.scrollTo(0,300));
     await page.locator("#view-help .help-bar.is-scrolled").waitFor();
     const scrolled=await look();
     assert.deepEqual(scrolled,atTop,label+": bar changes while scrolling");
     assert.equal(atTop.gap,0,label+": gap");
     assert.ok(atTop.left<=0&&atTop.width>=atTop.view,label+": not full width");
     assert.match(atTop.color,/^rgb\(/,label+": not opaque");
     assert.deepEqual(atTop.points,[true,true,true],label+": content beside bar");
     assert.equal(await page.locator("#helpSearch").isVisible(),false,label);
     await page.evaluate(()=>{document.body.style.paddingBottom=""});
    }
    // Aus der Hilfe geöffnet braucht es keinen zweiten Knopf neben „Zurück“.
    assert.equal(await page.locator(".help-bar [data-help-close]").count(),0,label);
    await back.click();
    assert.equal(await page.locator('#helpRoot[data-page="home"]').count(),1,label);
    assert.ok(await inViewport(page.locator("#helpSearch")),label+": home not shown from the top");
    // Zurück-Geste bzw. Browser-Zurück: Unterseite → Startseite, die Hilfe bleibt offen.
    await page.locator(category).click();
    await page.locator('.help-content [data-help-topic="restore-cloud"]').click();
    await page.evaluate(()=>window.history.back());
    await page.locator('#helpRoot[data-page="home"]').waitFor();
    assert.equal(await page.locator("#view-help.active").count(),1,label);
    // Aus der Startseite zurück in den Ausgangsbereich; der Verlaufseintrag wird abgeräumt.
    await page.locator(category).click();
    await page.locator('.help-bar [data-help-back]').click();
    await page.locator("#helpClose").click();
    assert.equal(await page.locator("#view-more.active").count(),1,label+": close help");
    await page.waitForFunction(()=>!window.history.state?.cwlHelp,null,{timeout:5000});
    await openHelp(page);
    await page.locator("#helpSearch").fill("passwort");
    await page.locator('.help-content [data-help-topic="password"]').first().click();
    assert.ok(await inViewport(heading),label+": search result not visible");
    if(width<900)await page.locator('.help-bar [data-help-back]').click();
    await page.locator("#helpSearch").fill("xyzxyz");
    assert.equal(await heading.innerText(),"Keine Treffer",label);
    await page.locator("#helpClose").click();
    await page.locator('.navbtn[data-view="summary"]').click();
    await page.locator('#view-summary [data-open-help="deployments"]').click();
    await page.locator("#helpRoot .help-article").waitFor();
    assert.match(await heading.innerText(),/Einsatzverteilung lesen/,label);
    assert.ok(await inViewport(heading),label+": context topic not visible");
    // Nur eine Schließen-Möglichkeit auf Unterseiten.
    assert.equal(await page.locator("#helpClose").isVisible(),false,label);
    const origin=page.locator(".help-bar [data-help-close]");
    assert.equal(await origin.innerText(),"Zu Einsätzen",label);
    await origin.click();
    assert.equal(await page.locator("#view-summary.active").count(),1,label+": return to origin");
   }finally{await page.close()}
  }
 }finally{await browser.close()}
});

test("A tap shows short feedback before the page changes; scrolling and the mouse show none",{timeout:60000},async()=>{
 const browser=await launch();
 try{
  const page=await openApp(browser,{width:390,height:844,touch:true});
  await openHelp(page);
  // Festhalten, welche Flächen hervorgehoben wurden und auf welcher Seite man dabei war.
  await page.evaluate(()=>{window.__tapped=[];new MutationObserver(list=>{for(const m of list)
    if(m.target.classList.contains("is-tapped"))window.__tapped.push([m.target.tagName,document.getElementById("helpRoot").dataset.page,performance.now()]);
    else if(m.oldValue?.includes("is-tapped"))window.__tapped.push(["off",document.getElementById("helpRoot").dataset.page,performance.now()]);
   }).observe(document.getElementById("view-help"),{subtree:true,attributes:true,attributeFilter:["class"],attributeOldValue:true})});
  const seen=()=>page.evaluate(()=>window.__tapped.splice(0));
  await page.evaluate(()=>window.scrollBy(0,200));
  assert.deepEqual(await seen(),[],"scrolling highlights");
  const card=page.locator('.help-card[data-help-category="data"]');
  await card.tap();
  await page.locator('#helpRoot[data-page="category"]').waitFor();
  const [on,off]=await seen();
  assert.equal(on[0],"BUTTON");
  assert.equal(on[1],"home","highlight must be visible on the page that was tapped");
  assert.ok(off[2]-on[2]>=100,"too short to notice: "+(off[2]-on[2]));
  // Zeile, Zurück-Leiste und aufklappbare Frage melden sich genauso.
  await page.locator('.help-content [data-help-topic="restore-cloud"]').tap();
  await page.locator('#helpRoot[data-page="topic"]').waitFor();
  assert.equal((await seen())[0][1],"category");
  await page.locator(".help-bar [data-help-back]").tap();
  await page.locator('#helpRoot[data-page="home"]').waitFor();
  assert.equal((await seen())[0][1],"topic");
  const question=page.locator(".help-faq summary").first();
  await question.tap();
  assert.equal(await page.locator(".help-faq details[open]").count(),1);
  // Die Frage bleibt stehen, ihre Markierung endet erst nach 140 ms. Das Ende abwarten, sonst zählt es unten zur Maus.
  await page.waitForFunction(()=>window.__tapped.length>=2);
  assert.equal((await seen())[0][0],"SUMMARY");
  // Die Maus braucht keine Verzögerung und keine Markierung.
  await page.locator('.help-card[data-help-category="data"]').click();
  assert.equal(await page.locator('#helpRoot[data-page="category"]').count(),1);
  assert.deepEqual(await seen(),[]);
 }finally{await browser.close()}
});

test("Help explains current Einsatzverteilung and availability",async()=>{
 assert.match(html,/cloudProgress\?"Ausgeführt":"Gespielt"/);
 assert.match(html,/cloudProgress\?"Offen":"Geplant"/);
 assert.match(html,/Tagen verfügbar/);
 const {topicById,blockTexts,plain}=await loadContent();
 const copy=["deployments","fairness"].map(id=>plain(topicById(id).blocks.flatMap(blockTexts).join(" "))).join(" ");
 for(const value of ["Ausgeführt","Offen","Gespielt","Geplant","Gesamt","6 von 7 Tagen verfügbar","kein Einsatzziel","in Clash fest","keine Garantie"])
  assert.ok(copy.includes(value),value);
});
