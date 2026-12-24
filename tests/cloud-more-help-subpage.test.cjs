"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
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
async function openApp(browser,{width,height=900,theme="arena",classes=[]}){
 const page=await browser.newPage({viewport:{width,height}});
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
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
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
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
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
     // Angedockt: bündig an der Kopfzeile, deckend über deren Breite, kein Text darüber oder daneben.
     await page.evaluate(()=>{document.body.style.paddingBottom="1000px";window.scrollTo(0,0);const c=document.querySelector("#helpRoot .help-content").getBoundingClientRect();window.scrollTo(0,c.top+120)});
     await page.locator("#helpRoot .help-bar.is-stuck").waitFor();
     const dock=await page.evaluate(()=>{const bar=document.querySelector("#helpRoot .help-bar"),b=bar.getBoundingClientRect(),h=document.querySelector(".topbar");
      const head=h&&/sticky|fixed/.test(getComputedStyle(h).position)?h.getBoundingClientRect().height:0;
      const style=getComputedStyle(bar,"::before");
      const points=[2,b.left+1,innerWidth/2,innerWidth-3].map(x=>bar.contains(document.elementFromPoint(x,b.top+b.height/2)));
      return {gap:Math.abs(b.top-head),left:b.left+parseFloat(style.left),right:b.right-parseFloat(style.right),width:document.documentElement.clientWidth,color:style.backgroundColor,points}});
     assert.ok(dock.gap<=1,label+": gap "+dock.gap);
     assert.ok(dock.left<=1&&dock.right>=dock.width-1,label+": not full width "+JSON.stringify(dock));
     assert.match(dock.color,/^rgb\(/,label+": not opaque");
     assert.deepEqual(dock.points,[true,true,true,true],label+": content beside bar");
     await page.evaluate(()=>{document.body.style.paddingBottom=""});
    }
    await back.click();
    assert.equal(await page.locator('#helpRoot[data-page="home"]').count(),1,label);
    assert.ok(await inViewport(page.locator("#helpSearch")),label+": home not shown from the top");
    // Zurück-Geste bzw. Browser-Zurück: Unterseite → Startseite, die Hilfe bleibt offen.
    await page.locator(category).click();
    await page.locator('.help-content [data-help-topic="restore-cloud"]').click();
    await page.evaluate(()=>window.history.back());
    await page.locator('#helpRoot[data-page="home"]').waitFor();
    assert.equal(await page.locator("#view-help.active").count(),1,label);
    // Aus einer Unterseite direkt zurück in den Ausgangsbereich.
    await page.locator(category).click();
    await page.locator('.help-bar [data-help-close]').click();
    assert.equal(await page.locator("#view-more.active").count(),1,label+": close help");
    await page.waitForFunction(()=>!window.history.state?.cwlHelp,null,{timeout:5000});
    await openHelp(page);
    await page.locator("#helpSearch").fill("passwort");
    await page.locator('.help-content [data-help-topic="password"]').first().click();
    assert.ok(await inViewport(heading),label+": search result not visible");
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
    await page.locator(".help-bar [data-help-close]").click();
    assert.equal(await page.locator("#view-summary.active").count(),1,label+": return to origin");
   }finally{await page.close()}
  }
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
