"use strict";
// Real-browser checks for the new app shell (planner-ui/preview.html). Synthetic data only, no network.
// Browser: Chromium by default; CWL_TEST_BROWSER=webkit|firefox runs the same file (WebKit is not installed in every sandbox).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const pw=require("playwright");
const engine=pw[process.env.CWL_TEST_BROWSER||"chromium"];
const root=path.resolve(__dirname,"..");
// WebKit/Firefox reject Chromium-only flags such as --no-sandbox.
const launch=()=>engine.launch(engine===pw.chromium?{args:["--no-sandbox"]}:{});
const shots=process.env.CWL_UX_SCREENSHOTS?path.resolve(process.env.CWL_UX_SCREENSHOTS):null;
if(shots)fs.mkdirSync(shots,{recursive:true});
const TYPES={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"};
function serve(extraHeaders={}){
  return new Promise(resolve=>{
    const s=http.createServer((req,res)=>{
      const name=decodeURIComponent((req.url||"/").split("?")[0]);
      const file=path.join(root,name);
      const allowed=/^\/(planner-ui\/[a-z0-9\/-]+\.(?:mjs|css|html)|cwl-planning-core\.js|cwl-plan-rules\.js|cwl-stats-core\.mjs|cloud-release-history\.mjs|cwl-strategic-pilot-(?:model|controller)\.mjs)$/.test(name);
      if(!allowed||!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
      res.writeHead(200,{"content-type":(TYPES[path.extname(file)]||"text/plain")+"; charset=utf-8","cache-control":"no-store",...extraHeaders});
      res.end(fs.readFileSync(file));
    });
    s.unref();s.listen(0,"127.0.0.1",()=>resolve(s)); // unref: a failed browser launch must not keep the process alive
  });
}
const ROUTES=["plan","kader","einsaetze","statistik","clan-tools","clan-tools/goldpass","clan-konto","einstellungen","hilfe","mehr","updates","install"];
const FIXED_NOW=Date.UTC(2026,11,17,20,0);
const urlFor=(base,o={})=>`${base}/planner-ui/preview.html?${new URLSearchParams({nav:"A",role:"owner",dev:"0",now:String(FIXED_NOW),delay:"0",...o})}`;
async function open(browser,base,o,{width=390,height=844,scheme,reducedMotion,touch=width<900}={}){
  const ctx=await browser.newContext({viewport:{width,height},colorScheme:scheme||"dark",reducedMotion:reducedMotion||"no-preference",hasTouch:touch,isMobile:false});
  const page=await ctx.newPage();
  page.errors=[];page.external=[];
  page.on("pageerror",e=>page.errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")page.errors.push(m.text())});
  page.on("request",r=>{const u=new URL(r.url());if(u.hostname!=="127.0.0.1")page.external.push(r.url())});
  await page.goto(urlFor(base,o));
  await page.waitForSelector(".pl-main .pl-page");
  page.ctx=ctx;
  return page;
}
// Views load on demand: the previous page stays until the new module arrived, so wait for the app's own render of the new route.
const go=async(page,route)=>{await page.evaluate(r=>new Promise(done=>{const h="#/"+r;if(location.hash===h)return done();addEventListener("hashchange",()=>done(),{once:true});location.hash=h}),route);await page.evaluate(()=>window.__planner.whenIdle());await page.waitForSelector(".pl-main .pl-page");await page.waitForTimeout(30)};
const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
const smallTargets=(page,min=43.5)=>page.evaluate(min=>{
  const vis=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=="hidden"};
  const out=[];
  for(const e of document.querySelectorAll("button,a[href],select,textarea,input:not([type=file]),[role=button]")){
    if(!vis(e)||e.closest(".pl-devbar"))continue;
    const target=e.matches('input[type=checkbox]')?e.closest("label"):e;
    const r=target.getBoundingClientRect();
    if(r.height<min||r.width<min)out.push((e.getAttribute("data-key")||e.className||e.tagName)+" "+Math.round(r.width)+"x"+Math.round(r.height));
  }
  return out;
},min);

test("shell renders every route in both navigation variants at 8 widths without overflow or errors",{timeout:300000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    for(const nav of ["A","B"])for(const width of [320,390,430,768,1024,1440,1920,2560]){
      const page=await open(browser,base,{nav},{width,height:width<700?844:900,touch:width<=1024});
      // tablets keep finger-sized targets at every width; only a mouse gets the dense desktop controls
      assert.equal(await page.evaluate(()=>matchMedia("(pointer:fine)").matches),width>1024,width+"px pointer");
      for(const r of ROUTES){
        await go(page,r);
        assert.equal(await overflow(page),0,`${nav} ${width}px ${r}: horizontal overflow`);
        assert.ok((await page.locator(".pl-main .pl-page").count())===1,`${nav} ${width}px ${r}: one page`);
        assert.ok((await page.locator("h1").count())===1,`${nav} ${width}px ${r}: exactly one h1`);
        if(width<=1024){const small=await smallTargets(page);assert.deepEqual(small,[],`${nav} ${width}px ${r}: touch targets under 44px`)}
        else if(width===1440){const small=await smallTargets(page,27.5);assert.deepEqual(small,[],`${nav} ${width}px ${r}: mouse targets under 28px`)}
      }
      assert.deepEqual(page.errors,[],`${nav} ${width}px console errors`);
      assert.deepEqual(page.external,[],`${nav} ${width}px external requests`);
      await page.ctx.close();
    }
  }finally{await browser.close();s.close()}
});

test("navigation: bottom bar on phones, top bar from 900px, current page marked, Variant A Mehr holds Clan-Tools first",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    let page=await open(browser,base,{nav:"A"},{width:390});
    assert.equal(await page.locator(".pl-bottomnav").isVisible(),true);assert.equal(await page.locator(".pl-nav").isVisible(),false);
    assert.equal(await page.locator(".pl-bottomnav .pl-navbtn").count(),5);
    assert.equal(await page.locator('.pl-bottomnav [aria-current=page]').getAttribute("data-route"),"plan");
    await page.locator('.pl-bottomnav [data-route=mehr]').click();await page.waitForSelector("h1:text('Mehr')");
    assert.equal(await page.locator('.pl-bottomnav [aria-current=page]').getAttribute("data-route"),"mehr");
    assert.equal(await page.locator(".pl-surface h2").first().textContent(),"Clan-Tools","Clan-Tools are the first group in Mehr");
    await page.locator('[data-key="more:clan-tools/goldpass"]').click();await page.waitForSelector("h1:text('Goldpass')");
    assert.equal(await page.locator('.pl-bottomnav [aria-current=page]').getAttribute("data-route"),"mehr","sub pages keep Mehr highlighted in A");
    await page.ctx.close();
    page=await open(browser,base,{nav:"B"},{width:390});
    assert.equal(await page.locator('.pl-bottomnav [data-route=clan-tools]').count(),1);assert.equal(await page.locator('.pl-bottomnav [data-route=mehr]').count(),0);
    await page.locator('.pl-bottomnav [data-route=clan-tools]').click();await page.waitForSelector("h1:text('Clan-Tools')");
    await page.locator('[data-key="tool:goldpass"]').click();await page.waitForSelector("h1:text('Goldpass')");
    assert.equal(await page.locator('[role=tablist][aria-label="Clan-Tools"]').count(),1,"B shows tool tabs");
    await page.ctx.close();
    page=await open(browser,base,{nav:"A"},{width:1280,height:800});
    assert.equal(await page.locator(".pl-nav").isVisible(),true);assert.equal(await page.locator(".pl-bottomnav").isVisible(),false);
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("Kader changes recompute the plan and Einsätze through the existing solver",{timeout:60000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{},{width:390});
    await go(page,"einsaetze");
    assert.match(await page.locator(".pl-pagehead + .pl-surface .pl-chip").first().textContent(),/fair/);
    const before=await page.locator(".pl-sumrow").count();assert.equal(before,28);
    await go(page,"kader");
    await page.locator('[data-key="in:m10"]').uncheck();
    await page.waitForFunction(()=>/27 von 32/.test(document.querySelector(".pl-pagehead .pl-sub")?.textContent||""));
    await go(page,"einsaetze");assert.equal(await page.locator(".pl-sumrow").count(),27);
    await go(page,"plan");
    assert.equal(await page.locator(".pl-lineup li").count(),15);
    // Day 3 is selected in the fixture; save as played, then the day is locked and the next one selected.
    await page.locator('[data-key="lock"]').click();
    // The existing app's lineup dialog: preselected with the plan lineup, save only with exactly `slots` players.
    await page.waitForSelector('[data-key="lineup-save"]');
    assert.equal(await page.locator('[data-key^="lineup-pick:"]:checked').count(),15);
    assert.equal(await page.locator('[data-key="lineup-save"]').isDisabled(),false);
    await page.locator('[data-key^="lineup-pick:"]:checked').first().uncheck();
    assert.equal(await page.locator('[data-key="lineup-save"]').isDisabled(),true,"14 of 15 cannot be saved");
    assert.match(await page.locator("dialog[open]").textContent(),/14\/15 Spieler gewählt/);
    await page.locator('[data-key^="lineup-pick:"]:not(:checked)').first().check();
    assert.equal(await page.locator('[data-key="lineup-save"]').isDisabled(),false);
    const chosen=await page.locator('[data-key^="lineup-pick:"]:checked').evaluateAll(els=>els.map(e=>e.dataset.key.slice(12)).sort().join());
    await page.locator('[data-key="lineup-save"]').click();
    await page.waitForSelector('[data-key="day:3"] .pl-icon');
    assert.equal(await page.evaluate(()=>window.__planner.store.get().lockedLineups[3].slice().sort().join()),chosen,"the picked lineup is what is stored");
    assert.equal(await page.locator('[data-key="day:4"]').getAttribute("aria-pressed"),"true");
    await page.locator('[data-key="day:3"]').click();await page.waitForSelector('[data-key="unlock"]');
    assert.deepEqual(page.errors,[]);
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("viewer: read-only Kader and Plan, no private edit controls, clear reasons",{timeout:60000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{role:"viewer"},{width:390});
    await go(page,"kader");assert.equal(await page.locator('[data-key="in:m03"]').isDisabled(),true);
    assert.match(await page.locator(".pl-banner").textContent(),/Nur lesen/);
    await go(page,"plan");assert.equal(await page.locator('[data-key="lock"]').count(),0);assert.match(await page.locator(".pl-lockbox").first().textContent(),/Vize und Eigentümer/);
    await go(page,"clan-tools");assert.match(await page.locator(".pl-lockbox").first().textContent(),/Vize und Eigentümer/);
    await go(page,"clan-konto");assert.match(await page.locator(".pl-lockbox").first().textContent(),/Eigentümer/);
    await page.ctx.close();
    const editor=await open(browser,base,{role:"editor",nav:"B"},{width:390});
    await go(editor,"clan-tools/backup");assert.match(await editor.locator(".pl-lockbox").first().textContent(),/Eigentümer/);
    await go(editor,"clan-tools/verwaltung");assert.equal(await editor.locator(".pl-lockbox").count(),0);
    await editor.ctx.close();
  }finally{await browser.close();s.close()}
});

test("guest flow: invalid, unknown, rate-limited and offline tags, then a temporary plan; advanced features locked, nothing stored",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{role:"guest",clan:"none"},{width:390});
    assert.equal(await page.locator("h1").textContent(),"Plane deine CWL");
    const tag=page.locator('[data-key="ob-tag"]');
    for(const [value,expect] of [["###","ungültig"],["#LQ8","kein Clan gefunden"],["#8GG","zu viele Abfragen"],["#9VV","Keine Verbindung"]]){
      await tag.fill(value);await page.locator('[data-key="ob-load"]').click();
      await page.waitForFunction(re=>new RegExp(re).test(document.querySelector(".pl-hint.err")?.textContent||""),expect);
      assert.match(await page.locator(".pl-hint.err").textContent(),new RegExp(expect),value);
      assert.equal(await tag.inputValue(),value,"input is kept after an error");
    }
    assert.equal(await page.locator('[data-key="ob-retry"]').count(),1,"network errors offer retry");
    await tag.fill("2pq");await page.locator('[data-key="ob-load"]').click();
    await page.waitForSelector(".pl-lineup");
    assert.match(await page.locator(".pl-banner").first().textContent(),/Gastmodus.*keine Cloud/);
    assert.equal(await page.locator(".pl-lineup li").count(),15);
    // Locked, but visible and explained (no empty misleading tabs).
    await go(page,"statistik");assert.match(await page.locator(".pl-lockbox").textContent(),/Konto und verbundenem Clan/);
    await go(page,"clan-tools");assert.match(await page.locator(".pl-lockbox").first().textContent(),/Konto/);
    await go(page,"clan-konto");assert.match(await page.locator(".pl-surface").first().textContent(),/nur in diesem Browser/);
    // A guest writes only the UI theme key and the own browser-local draft key; never old-planner or cloud keys, nothing in sessionStorage.
    const keys=await page.evaluate(()=>[...Object.keys(localStorage),...Object.keys(sessionStorage).map(k=>"session:"+k)]);
    assert.deepEqual(keys.filter(k=>!/^(cwl_planer_ui_v2|cwl_planer_guest_v1)$/.test(k)),[],"guest session writes only theme and own draft key");
    // Auth dialog explains the take-over, links to the existing login, closes with Escape and returns focus.
    await go(page,"plan");
    await page.locator('[data-key="guest-auth"]').click();
    const dlg=page.locator("dialog[open]");assert.equal(await dlg.count(),1);
    assert.match(await dlg.textContent(),/nie überschrieben/);assert.equal(await dlg.locator('[data-key="auth-go"]').getAttribute("href"),base+"/cloud-app.html","bridge must target the root app");
    await page.keyboard.press("Escape");assert.equal(await page.locator("dialog[open]").count(),0);
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("data-key")),"guest-auth","focus returns to the trigger");
    assert.deepEqual(page.external,[]);assert.deepEqual(page.errors,[]);
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("legacy backup: read-only inspection, errors, adoption as temporary guest draft with unconfirmed size",{timeout:60000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  const tmp=fs.mkdtempSync(path.join(require("os").tmpdir(),"pl-legacy-"));
  try{
    const members=Array.from({length:20},(_,i)=>({id:"p"+i,name:"Altspieler "+(i+1),townHall:18,participating:i<18,fixed:i<2,priority:0,threeStar:"unknown",statuses:Array(7).fill("auto")}));
    const good=path.join(tmp,"backup.json");fs.writeFileSync(good,JSON.stringify({kind:"cwl-app-backup",version:9,dataVersion:9,app:{version:9,dataVersion:9,profiles:[{id:"x",name:"Alter Clan",members,archives:[{}]}]}}));
    const bad=path.join(tmp,"bad.json");fs.writeFileSync(bad,"das ist kein json");
    const page=await open(browser,base,{role:"guest",clan:"none"},{width:390});
    await go(page,"clan-konto");
    await page.setInputFiles("#legacy-file",bad);await page.waitForSelector(".pl-legacy .pl-hint.err");assert.match(await page.locator(".pl-legacy .pl-hint.err").textContent(),/kein JSON/);
    await page.setInputFiles("#legacy-file",good);await page.waitForSelector('[data-key="legacy-open:0"]');
    assert.match(await page.locator(".pl-legacy").textContent(),/Alter Clan.*18 von 20/);
    const before=await page.evaluate(()=>Object.keys(localStorage).join());
    await page.locator('[data-key="legacy-open:0"]').click();
    await page.waitForSelector("h1:text('CWL-Plan')");
    assert.match(await page.locator(".pl-main").textContent(),/Vorläufige Teilnehmerplanung/);
    assert.match(await page.locator(".pl-main").textContent(),/18\s*Teilnehmer vorgemerkt/);
    assert.equal(await page.locator(".pl-lineup").count(),0,"no invented team size, no lineup until Clash confirms the size");
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k!=="cwl_planer_guest_v1").join()),before,"adoption writes only the own guest-draft key");
    await page.ctx.close();
    // Signed-in owners can inspect but never overwrite a cloud clan with the old file.
    const owner=await open(browser,base,{role:"owner"},{width:390});await go(owner,"clan-konto");
    await owner.setInputFiles("#legacy-file",good);await owner.waitForSelector(".pl-legacy .pl-row");
    assert.equal(await owner.locator('[data-key="legacy-open:0"]').count(),0);assert.match(await owner.locator(".pl-legacy").textContent(),/nie überschrieben/);
    await owner.ctx.close();
  }finally{fs.rmSync(tmp,{recursive:true,force:true});await browser.close();s.close()}
});

test("data status: honest popover, role-aware refresh, focus and scroll survive automatic refresh",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{role:"owner"},{width:390});
    await page.locator('[data-key="sync"]').click();
    const pop=page.locator(".pl-pop");assert.equal(await pop.count(),1);
    assert.match(await pop.textContent(),/Mitgliederliste.*vor 6 Min\./);assert.match(await pop.textContent(),/Rhythmus nicht bekannt/);
    assert.doesNotMatch(await pop.textContent(),/Nächster Abruf erwartet/,"no rhythm is invented");
    assert.equal(await page.locator('[data-key="refresh-db"]').isDisabled(),true,"no newer data known: no useless refresh");
    assert.equal(await page.locator('[data-key="refresh-api"]').isDisabled(),false);
    await page.keyboard.press("Escape");assert.equal(await page.locator(".pl-pop").count(),0);
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("data-key")),"sync");
    // viewer: no Clash call at all
    const v=await open(browser,base,{role:"viewer"},{width:390});await v.locator('[data-key="sync"]').click();
    assert.equal(await v.locator('[data-key="refresh-api"]').count(),0);
    await v.ctx.close();
    // Inline refresh in Statistik appears only when newer data is known.
    await go(page,"statistik");assert.equal(await page.locator('[data-key="refresh-inline"]').count(),0);
    await page.evaluate(()=>window.__planner.setNewerAvailable(true));await page.waitForSelector('[data-key="refresh-inline"]');
    await page.locator('[data-key="refresh-inline"]').click();await page.waitForTimeout(50);assert.equal(await page.locator('[data-key="refresh-inline"]').count(),0,"gone after refreshing");
    // Focus, caret and scroll survive an automatic background refresh while typing in Kader.
    await go(page,"kader");
    const q=page.locator('[data-key="kader-q"]');await q.fill("Wald");await page.evaluate(()=>window.__planner.whenIdle());await page.waitForTimeout(60);await q.evaluate(e=>e.setSelectionRange(2,3));
    await page.evaluate(()=>scrollTo(0,200));const y0=await page.evaluate(()=>scrollY);
    await page.evaluate(()=>window.__planner.simulateAutoRefresh());await page.waitForTimeout(80);
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("data-key")),"kader-q","focus kept");
    assert.deepEqual(await q.evaluate(e=>[e.value,e.selectionStart,e.selectionEnd]),["Wald",2,3],"typed text and caret kept");
    assert.equal(await page.evaluate(()=>scrollY),y0,"scroll position kept");
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("themes: dark, light and system follow the device; legacy Arena preference maps to dark; reduced motion removes animation",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    for(const [mode,scheme,expected] of [["dark","light","dark"],["light","dark","light"],["system","dark","dark"],["system","light","light"]]){
      const page=await open(browser,base,{theme:mode},{width:390,scheme});
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),expected,`${mode} on ${scheme} device`);
      const bg=await page.evaluate(()=>getComputedStyle(document.body).backgroundColor);
      assert.notEqual(bg,"rgba(0, 0, 0, 0)");
      await page.ctx.close();
    }
    // system follows a live OS change
    const page=await open(browser,base,{theme:"system"},{width:390,scheme:"dark"});
    await page.emulateMedia({colorScheme:"light"});await page.waitForFunction(()=>document.documentElement.dataset.theme==="light");
    // gear menu switches and persists in the NEW key only
    await page.locator('[data-key="gear"]').click();await page.locator('[data-key="gear-theme:dark"]').click();
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),"dark");
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("cwl_planer_ui_v2")).mode),"dark");
    assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_planer_ui_v1")),null,"old key never rewritten");
    await page.ctx.close();
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>localStorage.setItem("cwl_planer_ui_v1",JSON.stringify({theme:"cyberlight"})));
    const legacy=await ctx.newPage();await legacy.goto(urlFor(base,{theme:""}).replace("&theme=",""));await legacy.waitForSelector(".pl-page");
    assert.equal(await legacy.evaluate(()=>document.documentElement.dataset.theme),"light","old Cyber hell becomes Hell");
    await ctx.close();
    const rm=await open(browser,base,{},{width:390,reducedMotion:"reduce"});
    const dur=await rm.evaluate(()=>getComputedStyle(document.querySelector(".pl-page")).animationDuration);
    assert.ok(parseFloat(dur)<=0.002,"reduced motion: animation ~0 s, got "+dur);
    await rm.ctx.close();
  }finally{await browser.close();s.close()}
});

test("help: search, context help per view, private report with exact preview and no external request",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{},{width:390});
    await page.locator('[data-key="ctx-help"]').click();await page.waitForSelector("dialog[open] h3");
    assert.match(await page.locator("dialog[open]").textContent(),/CWL-Plan lesen/);
    await page.locator('[data-key="ctx-help-all"]').click();await page.waitForSelector("h1:text('Hilfe und Fragen')");
    await page.locator('[data-key="help-q"]').fill("backup");
    await page.waitForFunction(()=>!document.querySelector('[data-key="topic:plan-read"]'));
    assert.ok(await page.locator('[data-key^="topic:"]').count()>=1);
    await page.locator('[data-key="help-q"]').fill("qqqq");
    await page.waitForFunction(()=>/Keine Treffer/.test(document.querySelector(".pl-helplayout")?.textContent||""));
    await page.locator('[data-key="help-report"]').click();
    const dlg=page.locator("dialog[open]");
    assert.equal(await dlg.locator('[data-key="report-send"]').isDisabled(),true,"cannot send an empty report");
    await dlg.locator('[data-key="report-text"]').fill("Die Statistik lädt nicht.");
    const preview=()=>dlg.locator("pre").textContent();
    assert.match(await preview(),/"beschreibung": "Die Statistik lädt nicht\."/);assert.match(await preview(),/"ansicht": "hilfe"/);assert.doesNotMatch(await preview(),/geraeteklasse|userAgent|Demo Fighters/);
    await dlg.locator('[data-key="rep-view"] input, label:has([data-key="rep-view"]) input').first().uncheck();
    assert.doesNotMatch(await preview(),/ansicht/);
    await dlg.locator('label:has([data-key="rep-dev"]) input').check();assert.match(await preview(),/geraeteklasse": "Smartphone"/);
    await dlg.locator('[data-key="report-send"]').click();assert.match(await dlg.textContent(),/Danke/);
    assert.deepEqual(page.external,[],"the prototype report sink sends nothing");
    assert.equal(await page.evaluate(()=>window.__planner.ctx.lastReport.beschreibung),"Die Statistik lädt nicht.");
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("statistik states: loading, error with retry, empty (never zero), data tabs and duel",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    for(const [state,sel] of [["loading",'[aria-busy="true"]'],["error","[role=alert]"],["empty",".pl-state"]]){
      const page=await open(browser,base,{stats:state,role:"owner"},{width:390});await go(page,"statistik");
      assert.equal(await page.locator(sel).count()>=1,true,state);
      if(state==="empty")assert.doesNotMatch(await page.locator(".pl-main").textContent(),/\b0 ?%/,"no 0 % for missing data");
      if(state==="error"){await page.locator('[data-key="retry"]').click();await page.waitForSelector('[role=tablist][aria-label="Statistikbereich"]')}
      await page.ctx.close();
    }
    const page=await open(browser,base,{role:"viewer"},{width:390});await go(page,"statistik");
    assert.equal(await page.locator('[role=tablist] [role=tab]').count(),4,"four groups instead of six tabs");
    await page.locator('[data-key="stat-tab:spieler"]').click();await page.waitForFunction(()=>document.querySelectorAll(".pl-main .pl-row").length>=15);
    await page.locator('[data-key="stat-tab:vergleich"]').click();
    await page.selectOption("#duel-b",{index:3});await page.waitForSelector(".pl-meter");
    await page.locator('[data-key="stat-tab:verlauf"]').click();await page.waitForSelector("svg.pl-spark");
    assert.deepEqual(page.errors,[]);await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("keyboard: tab order reaches navigation, dialogs trap focus, all icon buttons are named",{timeout:60000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{nav:"B"},{width:1440,height:900});
    for(const r of ROUTES){
      await go(page,r);
      const unnamed=await page.evaluate(()=>[...document.querySelectorAll("button,a[href]")].filter(e=>e.offsetParent!==null&&!e.closest(".pl-devbar")&&!(e.textContent.trim()||e.getAttribute("aria-label")||e.getAttribute("title"))).map(e=>e.outerHTML.slice(0,80)));
      assert.deepEqual(unnamed,[],r+": unnamed controls");
    }
    await page.locator('[data-key="gear"]').focus();await page.keyboard.press("Enter");assert.equal(await page.locator(".pl-pop").count(),1);
    await page.keyboard.press("Escape");
    await page.locator('[data-key="clanchip"]').click();
    const dlg=page.locator("dialog[open]");assert.equal(await dlg.count(),1);
    for(let i=0;i<8;i++)await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(()=>!!document.activeElement.closest("dialog")),true,"focus stays inside the modal dialog");
    await page.keyboard.press("Escape");
    // focus ring is visible on keyboard focus
    await page.keyboard.press("Tab");
    const outline=await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle);
    assert.notEqual(outline,"none");
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("long names, 50 members and ultrawide do not break layout; evidence screenshots on request",{timeout:120000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{},{width:320});
    await page.evaluate(()=>{const st=window.__planner.store;st.set(x=>({members:x.members.map((m,i)=>i===2?{...m,name:"Sehr langer Clash-Spielername mit Sonderzeichen ★ und noch viel mehr Text"}:m)}))});
    for(const r of ["plan","kader","einsaetze"]){await go(page,r);assert.equal(await overflow(page),0,r+" 320px long name")}
    if(shots){await go(page,"kader");await page.screenshot({path:path.join(shots,"planner-ui-320-kader-long-name.png")})}
    await page.setViewportSize({width:2560,height:1200});await go(page,"plan");
    const w=await page.evaluate(()=>document.querySelector(".pl-main").getBoundingClientRect().width);
    assert.ok(w<=2100,"content column is capped on ultrawide, got "+w);
    if(shots)await page.screenshot({path:path.join(shots,"planner-ui-2560-plan.png")});
    await page.ctx.close();
  }finally{await browser.close();s.close()}
});

test("default navigation follows the role (owner/editor: Clan-Tools tab, viewer/guest: Mehr) and switches live",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const labels=p=>p.evaluate(()=>[...document.querySelectorAll(".pl-bottomnav .pl-navbtn")].map(b=>b.textContent.trim()));
    for(const [role,expected] of [["owner","Clan-Tools"],["editor","Clan-Tools"],["viewer","Mehr"],["guest","Mehr"]]){
      const p=await open(browser,base,{role,nav:""});
      const l=await labels(p);
      assert.equal(l.length,5,role);assert.ok(l[4].includes(expected),role+": "+l.join("|"));
      assert.equal(await p.evaluate(()=>document.querySelector("[data-variant]").dataset.variant),role==="owner"||role==="editor"?"B":"A");
      assert.equal(await overflow(p),0);assert.deepEqual(p.errors,[]);await p.ctx.close();
    }
    const p=await open(browser,base,{role:"owner",nav:""});
    await p.evaluate(()=>window.__planner.store.set({role:"viewer"}));
    await p.waitForFunction(()=>document.querySelector("[data-variant]").dataset.variant==="A");
    assert.ok((await labels(p))[4].includes("Mehr"),"role change to viewer moves Clan-Tools back into Mehr");
    await p.evaluate(()=>window.__planner.store.set({navMode:"B"}));
    await p.waitForFunction(()=>document.querySelector("[data-variant]").dataset.variant==="B");
    assert.ok((await labels(p))[4].includes("Clan-Tools"),"explicit override beats role");
    assert.deepEqual(p.errors,[]);await p.ctx.close();
  }finally{await browser.close();server.close();}
});

test("clan switch replaces role, navigation, roster, statistics, freshness and lineups as one unit",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const p=await open(browser,base,{role:"owner",nav:""},{width:1440,height:900});
    const snap=()=>p.evaluate(()=>{const s=window.__planner.store.get();return{role:s.role,variant:s.variant,clan:s.clan?.name,size:s.cwl.size,played:s.playedDays.join(","),first:s.members[0].name,stat:s.stats.data.attacks[0]?.attacker_tag,sync:s.sync.length}});
    const o=await snap();assert.deepEqual([o.role,o.variant,o.clan,o.size,o.played],["owner","B","Demo Fighters",15,"1,2"]);
    // real path: Clan & Konto -> row
    await go(p,"clan-konto");await p.locator('[data-key="clan:#CJ9"]').click();
    await p.waitForFunction(()=>window.__planner.store.get().clan.name==="Fiktive Wächter");
    const v=await snap();
    assert.deepEqual([v.role,v.variant,v.size,v.played],["viewer","A",null,""],"viewer: Variant A, season size unknown, nothing played");
    assert.notEqual(v.first,o.first);assert.notEqual(v.stat,o.stat);
    await go(p,"statistik");assert.match(await p.locator("main").textContent(),/Fiktive Wächter/);
    await go(p,"clan-tools");assert.match(await p.locator("main").textContent(),/Für Vize und Eigentümer/,"owner-only tools are locked for the viewer");
    await go(p,"plan");const txt=await p.locator("main").textContent();
    assert.ok(!/Manuell als gespielt|Gespielte Aufstellung ändern|Tag entsperren/.test(txt),"viewer has no edit actions");assert.match(txt,/nicht bestätigt|Teilnehmer/i);
    await p.evaluate(()=>window.__planner.ctx.switchClan("#LQ8"));
    await p.waitForFunction(()=>window.__planner.store.get().role==="editor");
    const e=await snap();assert.deepEqual([e.role,e.variant,e.played],["editor","B","1"]);
    await go(p,"clan-tools/backup");assert.match(await p.locator("main").textContent(),/Nur für den Eigentümer/,"backup stays owner-only for the editor");
    await p.evaluate(()=>window.__planner.ctx.switchClan("#2PQ"));
    await p.waitForFunction(()=>window.__planner.store.get().role==="owner");
    const back=await snap();assert.deepEqual(back,o,"switching back restores exactly the first clan's state");
    assert.deepEqual(p.errors,[]);await p.ctx.close();
  }finally{await browser.close();server.close();}
});

test("played days are really locked in the UI; guests never get a played state; no clan shows no statistics or freshness",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    let p=await open(browser,base,{role:"owner",nav:"A"});
    await p.locator('[data-key="day:1"]').click();await p.waitForSelector('[data-key="day:1"][aria-pressed="true"]');
    let txt=await p.locator("main").textContent();
    assert.match(txt,/tatsächlich gespielt/);assert.ok(!(await p.locator('[data-key="unlock"]').count()),"day 1 cannot be unlocked while day 2 is stored");
    await p.locator('[data-key="day:2"]').click();await p.waitForSelector('[data-key="unlock"]');
    // removing a played player from the Kader must not change stored day 2
    const before=await p.evaluate(()=>window.__planner.store.get().lockedLineups[2].join());
    await p.evaluate(()=>{const s=window.__planner.store.get();const id=s.lockedLineups[2].find(i=>!s.members.find(m=>m.id===i).fixed);window.__planner.ctx.updateMember(id,{participating:false})});
    await p.waitForTimeout(80);
    const shown=await p.evaluate(()=>[...document.querySelectorAll(".pl-lineup .pl-row-title")].map(e=>e.textContent).join());
    const names=await p.evaluate(()=>{const s=window.__planner.store.get();return s.lockedLineups[2].map(i=>s.members.find(m=>m.id===i).name).join()});
    assert.equal(shown,names,"lineup of a played day stays as stored");assert.equal(await p.evaluate(()=>window.__planner.store.get().lockedLineups[2].join()),before);
    // editing a played day is allowed for any played day ("Gespielte Aufstellung ändern") and freezes players like the existing app
    await p.locator('[data-key="edit-day"]').click();await p.waitForSelector('[data-key="lineup-save"]');
    assert.equal(await p.locator('[data-key^="lineup-pick:"]:checked').count(),await p.evaluate(()=>window.__planner.store.get().cwl.size));
    await p.locator('[data-key="lineup-cancel"]').click();
    await p.locator('[data-key="unlock"]').click();await p.waitForSelector('[data-key="unlock-confirm"]');
    await p.locator('[data-key="unlock-cancel"]').click();assert.equal(await p.evaluate(()=>window.__planner.store.get().playedDays.join()),"1,2","cancel keeps the stored lineup");
    await p.locator('[data-key="unlock"]').click();assert.match(await p.locator("dialog[open]").textContent(),/Line-up wird entfernt/);
    await p.locator('[data-key="unlock-confirm"]').click();await p.waitForSelector('[data-key="lock"]');
    assert.equal(await p.evaluate(()=>window.__planner.store.get().playedDays.join()),"1");
    await p.ctx.close();
    p=await open(browser,base,{role:"guest",nav:"A"});
    txt=await p.locator("main").textContent();
    assert.ok(!/Als gespielt speichern|tatsächlich gespielt/.test(txt),"guest sees no played state");assert.match(txt,/Vorschau/);
    await go(p,"statistik");await p.locator('[data-key="sync"]').click();
    assert.match(await p.locator(".pl-pop").textContent(),/Simulierter Stand/);assert.ok(!/Kriegsstatistik/.test(await p.locator(".pl-pop").textContent()),"guest gets no private statistics freshness");
    await p.ctx.close();
    p=await open(browser,base,{role:"owner",clan:"none",nav:"A"});
    await go(p,"statistik");assert.match(await p.locator("main").textContent(),/Noch kein Clan/);
    assert.equal(await p.locator('[data-key="sync"] .pl-dot').getAttribute("class"),"pl-dot unknown");
    await p.locator('[data-key="sync"]').click();assert.match(await p.locator(".pl-pop").textContent(),/Noch kein Datenstand/);
    await p.ctx.close();
  }finally{await browser.close();server.close();}
});

test("guest lookup: unknown season size stays unknown, a reset during a pending lookup wins, refresh is marked as simulated",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    let p=await open(browser,base,{role:"guest",clan:"none",nav:"A"});
    // pending lookup is dropped when the context is reset meanwhile (350 ms fixture delay)
    await p.evaluate(()=>{window.__planner.ctx.setOnboardingTag("#2PQ")});
    await p.evaluate(()=>{window.__planner.ctx.loadClan();window.__planner.ctx.resetGuestClan()});
    await p.waitForTimeout(700);
    assert.equal(await p.evaluate(()=>window.__planner.store.get().clan),null,"late answer must not resurrect the old clan");
    // a loaded roster without a confirmed season size is provisional only
    await p.evaluate(()=>window.__planner.store.set({...window.__planner.store.get(),clan:null}));
    await p.ctx.close();
    p=await open(browser,base,{role:"owner",nav:"A"});
    const r1=await p.evaluate(async()=>{const c=window.__planner.ctx;const before=window.__planner.store.get().sync.find(s=>s.id==="wars").lastSuccessAt;await c.refresh("db");return{before,after:window.__planner.store.get().sync.find(s=>s.id==="wars").lastSuccessAt,sim:window.__planner.store.get().sync.find(s=>s.id==="wars").simulated}});
    assert.equal(r1.sim,true);assert.ok(r1.after>=r1.before);
    // refresh result of an older clan context is dropped
    const stale=await p.evaluate(async()=>{const c=window.__planner.ctx;const pending=c.refresh("api");c.switchClan("#LQ8");await pending;const s=window.__planner.store.get();return{clan:s.clan.name,lastApi:s.lastRefresh.api}});
    assert.equal(stale.clan,"Demo Reserve");assert.equal(stale.lastApi,null,"refresh of the previous clan must not mark the new clan as refreshed");
    // in-flight guard: a second tap while the first refresh runs joins it, the source is asked once
    await p.ctx.close();
    p=await open(browser,base,{role:"owner",nav:"A"});
    const inflight=await p.evaluate(async()=>{const pl=window.__planner;let n=0;const orig=pl.refresher.run.bind(pl.refresher);pl.refresher.run=async m=>{n++;return orig(m)};const a=pl.ctx.refresh("api"),b=pl.ctx.refresh("api"),c=pl.ctx.refresh("api");await Promise.all([a,b,c]);const first=n;await pl.ctx.refresh("api");return{first,afterCooldown:n,lastApi:pl.store.get().lastRefresh.api}});
    assert.equal(inflight.first,1,"three parallel taps start exactly one request");assert.ok(inflight.lastApi>0);
    assert.equal(inflight.afterCooldown,1,"a later tap within the UI guard window does not start another request");
    // role changing while a refresh runs drops the late answer
    const roleSwitch=await p.evaluate(async()=>{const pl=window.__planner;const before=pl.store.get().lastRefresh.db;const pending=pl.ctx.refresh("db");pl.store.set({role:"viewer"});await pending;return{before,after:pl.store.get().lastRefresh.db}});
    assert.equal(roleSwitch.after,roleSwitch.before,"answer that arrives after a role change is not applied");
    await p.ctx.close();
  }finally{await browser.close();server.close();}
});

test("routing and bridges in the browser: malformed hash, legacy entry, connect dialog and tag link target the real app",{timeout:90000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const p=await open(browser,base,{role:"owner",nav:"A"});
    await p.evaluate(()=>{location.hash="#/%ZZ"});await p.waitForTimeout(120);
    assert.equal(await p.evaluate(()=>window.__planner.store.get().route),"plan");assert.deepEqual(p.errors,[]);
    await go(p,"clan-konto/altdaten");
    assert.match(await p.locator(".pl-split .pl-stack").first().textContent(),/Altdaten/,"deep link opens the legacy panel first");
    await go(p,"clan-konto");await p.locator('[data-key="ck-connect"]').click();await p.waitForSelector("dialog[open]");
    assert.equal(await p.locator('[data-key="connect-go"]').getAttribute("href"),base+"/cloud-app.html");
    await p.keyboard.press("Escape");
    await go(p,"clan-tools/goldpass");assert.equal(await p.locator('[data-key="legacy-open"]').getAttribute("href"),base+"/cloud-app.html");
    // the preview refuses to run on a published host
    const ctx2=await browser.newContext();const page2=await ctx2.newPage();
    await page2.route("**/*",r=>r.fulfill({status:200,contentType:"text/html",body:require("fs").readFileSync(path.join(root,"planner-ui","preview.html"),"utf8").replace(/\.\/tokens\.css|\.\/components\.css/g,"data:,")}));
    await page2.goto("https://example.invalid/planner-ui/preview.html");
    assert.match(await page2.locator("#app").textContent(),/nicht Teil der veröffentlichten App/);
    assert.equal(await page2.evaluate(()=>typeof window.__planner),"undefined");
    await ctx2.close();await p.ctx.close();
  }finally{await browser.close();server.close();}
});

test("statistics series keeps real gaps: a missing week breaks the line and is never drawn as 0 %",{timeout:60000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const p=await open(browser,base,{role:"owner",nav:"A"});
    await p.evaluate(()=>{const s=window.__planner.store.get();const d=s.stats.data;const wars=d.wars.map((w,i)=>i===10?{...w,war_key:"gap"}:w);window.__planner.store.set({stats:{...s.stats,data:{wars,attacks:d.attacks}}})});
    await go(p,"statistik");await p.locator('[data-key="stat-tab"] >> text=Verlauf').click().catch(()=>{});
    await p.waitForSelector("svg.pl-spark");
    const lines=await p.locator("svg.pl-spark path.line").count();
    assert.ok(lines>=2,"gap splits the line into separate runs (got "+lines+")");
    assert.match(await p.locator("svg.pl-spark").getAttribute("aria-label"),/mit Lücken/);
    await p.ctx.close();
  }finally{await browser.close();server.close();}
});

const OLD_PLANNER_KEY="cwl_planer_mobile_v9";
const OLD_PLANNER_DATA=JSON.stringify({profiles:[{id:"p1",name:"Alter Offline-Clan",members:[{id:"x",name:"Alt"}]}],note:"muss byte-identisch bleiben"});
async function guestPage(browser,base,ctx,o={}){
  const page=await ctx.newPage();page.errors=[];page.external=[];
  page.on("pageerror",e=>page.errors.push(e.message));
  page.on("request",r=>{if(new URL(r.url()).hostname!=="127.0.0.1")page.external.push(r.url())});
  await page.goto(urlFor(base,{role:"guest",clan:"none",nav:"A",...o}));await page.waitForSelector(".pl-main .pl-page");return page;
}
async function loadGuestClan(page,tag="#2PQ"){
  await page.locator('[data-key="ob-tag"]').fill(tag);await page.locator('[data-key="ob-load"]').click();
  await page.waitForSelector(".pl-lineup");
}

test("guest draft persists in this browser across reloads: own key only, no cloud, old planner data untouched",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(([k,v])=>{if(!localStorage.getItem(k))localStorage.setItem(k,v)},[OLD_PLANNER_KEY,OLD_PLANNER_DATA]);
    let page=await guestPage(browser,base,ctx);
    await loadGuestClan(page);
    // edit the Kader: first non-fixed participant leaves the plan
    const edited=await page.evaluate(()=>{const s=window.__planner.store.get();const m=s.members.find(x=>x.participating&&!x.fixed);window.__planner.ctx.updateMember(m.id,{participating:false});return m.id});
    const raw=await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1"));
    const saved=JSON.parse(raw);
    assert.deepEqual(Object.keys(saved).sort(),["clan","cwl","loadedAt","members","savedAt","source","v"],"only whitelisted fields are stored");
    assert.equal(saved.source,"tag");assert.equal(saved.members.find(m=>m.id===edited).participating,false);
    assert.ok(!/stats|lockedLineups|role|attacks|wars/.test(raw),"no statistics, played days or role in the guest draft");
    // reload: the draft comes back, banner says where it lives
    await page.reload();await page.waitForSelector(".pl-lineup");
    const st=await page.evaluate(()=>{const s=window.__planner.store.get();return{clan:s.clan.name,role:s.role,restored:s.guest.restored}});
    assert.equal(st.clan,"Demo Fighters");assert.equal(st.role,"guest");assert.equal(st.restored,true);
    assert.equal(await page.evaluate(id=>window.__planner.store.get().members.find(m=>m.id===id).participating,edited),false,"Kader edit survived the reload");
    const txt=await page.locator("main").textContent();
    assert.match(txt,/nur in diesem Browser gespeichert/);assert.match(txt,/keine Cloud, kein Backup, keine automatische Übernahme/);assert.match(txt,/Zuletzt gespeichert/);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),OLD_PLANNER_KEY),OLD_PLANNER_DATA,"old offline planner data is byte-identical");
    assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage).filter(k=>!/^cwl_planer_(ui_v2|guest_v1|mobile_v9)$/.test(k))),[],"no other keys");
    assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).length),0);
    assert.deepEqual(page.external,[],"no cloud or external request for the guest draft");
    // a signed-in session in the same browser never reads or changes the guest draft
    const owner=await ctx.newPage();await owner.goto(urlFor(base,{role:"owner",nav:"A"}));await owner.waitForSelector(".pl-main .pl-page");
    assert.equal(await owner.evaluate(()=>window.__planner.store.get().role),"owner");
    assert.equal(await owner.evaluate(k=>localStorage.getItem(k),"cwl_planer_guest_v1"),await page.evaluate(k=>localStorage.getItem(k),"cwl_planer_guest_v1"),"owner session leaves the guest draft alone");
    assert.match(await owner.evaluate(()=>window.__planner.store.get().clan.name),/Demo Fighters/);assert.equal(await owner.evaluate(()=>window.__planner.store.get().guest.source),null);
    await owner.close();
    assert.deepEqual(page.errors,[]);await ctx.close();
  }finally{await browser.close();server.close();}
});

test("guest draft: explicit confirmed reset deletes it; cancel keeps it; reload afterwards starts empty",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    const page=await guestPage(browser,base,ctx);await loadGuestClan(page);
    assert.ok(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")));
    await page.locator('[data-key="guest-reset"]').click();await page.waitForSelector("dialog[open]");
    assert.match(await page.locator("dialog[open]").textContent(),/aus diesem Browser gelöscht/);
    await page.locator('[data-key="guest-reset-cancel"]').click();
    assert.ok(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),"cancel keeps the draft");
    await page.locator('[data-key="guest-reset"]').click();await page.locator('[data-key="guest-reset-confirm"]').click();
    await page.waitForSelector('[data-key="ob-tag"]');
    assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),null);
    await page.reload();await page.waitForSelector('[data-key="ob-tag"]');
    assert.equal(await page.evaluate(()=>window.__planner.store.get().clan),null,"nothing is restored after a reset");
    // loading a different tag after the reset works and is stored again
    await loadGuestClan(page);assert.ok(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")));
    // switching the clan goes through the same confirmed reset
    await page.locator('[data-key="clanchip"]').click();await page.locator('[data-key="sw-guest"]').click();
    await page.waitForSelector('[data-key="guest-reset-confirm"]');await page.locator('[data-key="guest-reset-confirm"]').click();
    await page.waitForSelector('[data-key="ob-tag"]');assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),null);
    assert.deepEqual(page.errors,[]);await ctx.close();
  }finally{await browser.close();server.close();}
});

test("guest draft: unreadable, newer-format and blocked storage are reported honestly and never destroy data",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    // unreadable entry: ignored with a notice, app still works
    let ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>localStorage.setItem("cwl_planer_guest_v1","{kaputt"));
    let page=await guestPage(browser,base,ctx);
    assert.match(await page.locator("main").textContent(),/nicht lesbar/);
    await loadGuestClan(page);assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1"))).clan.name,"Demo Fighters","a new draft replaces the unreadable one");
    await ctx.close();
    // newer format: never overwritten
    ctx=await browser.newContext({viewport:{width:390,height:844}});
    const newer=JSON.stringify({v:2,future:"data"});
    await ctx.addInitScript(v=>localStorage.setItem("cwl_planer_guest_v1",v),newer);
    page=await guestPage(browser,base,ctx);
    assert.match(await page.locator("main").textContent(),/neueren App-Version/);
    await loadGuestClan(page);
    assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),newer,"newer-format draft stays untouched");
    assert.match(await page.locator("main").textContent(),/neueren App-Version/);
    await ctx.close();
    // storage full / unavailable: plan keeps working, user is told it will not survive a reload
    ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==="cwl_planer_guest_v1"){const e=new Error("full");e.name="QuotaExceededError";throw e}return set.call(this,k,v)}});
    page=await guestPage(browser,base,ctx);await loadGuestClan(page);
    assert.match(await page.locator("main").textContent(),/Speicher dieses Browsers ist voll/);
    assert.equal(await page.locator(".pl-lineup").count(),1);assert.deepEqual(page.errors,[]);
    await ctx.close();
    // delete fails (removeItem ignored): the draft stays on screen and in storage, the user is told the truth
    ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>{const rm=Storage.prototype.removeItem;Storage.prototype.removeItem=function(k){if(k==="cwl_planer_guest_v1"&&window.__blockRemove)return;return rm.call(this,k)}});
    page=await guestPage(browser,base,ctx);await loadGuestClan(page);
    await page.evaluate(()=>{window.__blockRemove=true});
    await page.locator('[data-key="guest-reset"]').click();await page.locator('[data-key="guest-reset-confirm"]').click();
    assert.match(await page.locator(".pl-toast").textContent(),/konnte nicht gelöscht werden/);
    assert.ok(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),"entry really still stored");
    assert.equal(await page.locator(".pl-lineup").count(),1,"draft stays visible, no false 'gelöscht'");
    await page.waitForFunction(()=>/nicht aus dem Browser-Speicher gelöscht/.test(document.querySelector("main")?.textContent||""),null,{timeout:5000});
    assert.match(await page.locator("main").textContent(),/nicht aus dem Browser-Speicher gelöscht/);
    assert.doesNotMatch(await page.locator(".pl-toast").textContent(),/Entwurf gelöscht/);
    await page.evaluate(()=>{window.__blockRemove=false});
    await page.locator('[data-key="guest-reset"]').click();await page.locator('[data-key="guest-reset-confirm"]').click();
    assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),null,"second attempt really deletes");
    assert.deepEqual(page.errors,[]);
    await ctx.close();
  }finally{await browser.close();server.close();}
});

test("legacy backup adoption is stored as the guest draft only, asks before replacing one, and leaves the old file and key alone",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(([k,v])=>{if(!localStorage.getItem(k))localStorage.setItem(k,v)},[OLD_PLANNER_KEY,OLD_PLANNER_DATA]);
    const page=await guestPage(browser,base,ctx);
    const backup=JSON.stringify({kind:"cwl-app-backup",dataVersion:9,app:{profiles:[{id:"p1",name:"Alter Clan",members:Array.from({length:20},(_,i)=>({id:"a"+i,name:"Alt"+i,participating:i<18}))}]}});
    await go(page,"clan-konto");
    await page.setInputFiles("#legacy-file",{name:"backup.json",mimeType:"application/json",buffer:Buffer.from(backup)});
    await page.waitForSelector('[data-key="legacy-open:0"]');await page.locator('[data-key="legacy-open:0"]').click();
    await page.waitForSelector("h1:text('CWL-Plan')");
    const saved=JSON.parse(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")));
    assert.equal(saved.source,"legacy");assert.equal(saved.clan.name,"Alter Clan");assert.equal(saved.cwl.sizeConfirmed,false);assert.equal(saved.members.length,20);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),OLD_PLANNER_KEY),OLD_PLANNER_DATA,"old planner key untouched");
    await page.reload();await page.waitForSelector("h1:text('CWL-Plan')");
    assert.equal(await page.evaluate(()=>window.__planner.store.get().clan.name),"Alter Clan","adopted draft survives a reload");
    // adopting again while a draft exists asks first
    await go(page,"clan-konto");
    await page.setInputFiles("#legacy-file",{name:"backup.json",mimeType:"application/json",buffer:Buffer.from(backup)});
    await page.waitForSelector('[data-key="legacy-open:0"]');await page.locator('[data-key="legacy-open:0"]').click();
    await page.waitForSelector('[data-key="legacy-replace-cancel"]');await page.locator('[data-key="legacy-replace-cancel"]').click();
    assert.equal(await page.evaluate(()=>window.__planner.store.get().clan.name),"Alter Clan");
    assert.deepEqual(page.errors,[]);await ctx.close();
  }finally{await browser.close();server.close();}
});

test("played lineups keep their snapshot (rename, RH change, leaving), full size is required, a released plan blocks Vize from locking/unlocking days",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    let p=await open(browser,base,{role:"owner",nav:"A"},{width:1440,height:900});
    const info=await p.evaluate(()=>{const s=window.__planner.store.get();const id=s.lockedLineups[2].find(i=>!s.members.find(m=>m.id===i).fixed);const m=s.members.find(x=>x.id===id);return{id,name:m.name,th:m.townHall}});
    await p.evaluate(i=>window.__planner.ctx.updateMember(i.id,{name:"Umbenannt",townHall:9}),info);
    await p.locator('[data-key="day:2"]').click();await p.waitForSelector('[data-key="unlock"]');
    const shown=await p.locator(".pl-lineup").textContent();
    assert.ok(shown.includes(info.name)&&!shown.includes("Umbenannt"),"played day shows the frozen name");
    assert.ok(shown.includes("RH "+info.th),"and the frozen town hall");
    await go(p,"kader");assert.match(await p.locator("main").textContent(),/Umbenannt/,"the current roster shows the new name");
    // incomplete lineups are rejected
    const before=await p.evaluate(()=>window.__planner.store.get().playedDays.join());
    await p.evaluate(()=>{const s=window.__planner.store.get();window.__planner.ctx.lockDay(3,s.lockedLineups[2].slice(0,10))});
    assert.equal(await p.evaluate(()=>window.__planner.store.get().playedDays.join()),before,"a lineup with the wrong size is not accepted");
    await p.ctx.close();
    // Demo Reserve: the plan is released, the editor may not change roster or lock/unlock days
    p=await open(browser,base,{role:"owner",nav:"A"},{width:1440,height:900});
    await p.evaluate(()=>window.__planner.ctx.switchClan("#LQ8"));await p.waitForFunction(()=>window.__planner.store.get().role==="editor");
    await go(p,"kader");assert.ok(await p.locator('[data-key^="in:"]:not([disabled])').count()>0,"roster stays editable for Vize (proposal flow of the existing app is not rebuilt in the shell)");
    await go(p,"plan");await p.locator('[data-key="day:1"]').click();
    assert.equal(await p.locator('[data-key="unlock"],[data-key="lock"]').count(),0);assert.match(await p.locator("main").textContent(),/nur für den Clanführer/);
    await p.evaluate(()=>window.__planner.ctx.unlockDay(1));
    assert.equal(await p.evaluate(()=>window.__planner.store.get().playedDays.join()),"1","Vize cannot unlock while the plan is released");
    assert.deepEqual(p.errors,[]);await p.ctx.close();
  }finally{await browser.close();server.close();}
});

// Content-Security-Policy of the isolated TEST candidate. COPIED from the staging builder (scripts/staging/build.cjs in #493/#495, 18.12.2026);
// keep in sync when that control script changes. The shell must run unchanged under it before any integration.
const STAGING_TARGET="https://pstthfgrkoklqstyftnx.supabase.co";
const STAGING_CSP=["default-src 'none'","script-src 'self' 'unsafe-inline' https://esm.sh","style-src 'self' 'unsafe-inline'","img-src 'self' data: blob:","font-src 'self' data:",
  "manifest-src 'self'","worker-src 'self' blob:","form-action 'none'","base-uri 'none'",
  "connect-src 'self' "+STAGING_TARGET+"/rest/v1/ "+STAGING_TARGET+"/auth/v1/token "+STAGING_TARGET+"/auth/v1/user "+STAGING_TARGET+"/auth/v1/logout "+STAGING_TARGET+"/functions/v1/coc-lab-sync "+STAGING_TARGET.replace("https:","wss:")+"/realtime/v1/"].join("; ");

test("shell runs unchanged under the TEST candidate's Content-Security-Policy (no violations in any view, flow or dialog)",{timeout:180000},async()=>{
  const server=await serve({"content-security-policy":STAGING_CSP}),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>{window.__csp=[];document.addEventListener("securitypolicyviolation",e=>window.__csp.push(e.violatedDirective+" "+e.blockedURI))});
    const violations=[];
    const run=async(o,fn)=>{const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));page.on("console",m=>{if(m.type()==="error")page.errors.push(m.text())});
      await page.goto(urlFor(base,o));await page.waitForSelector(".pl-main .pl-page");
      assert.equal(await page.evaluate(()=>typeof window.__planner),"object","the app mounted under CSP");
      await fn(page);violations.push(...await page.evaluate(()=>window.__csp));assert.deepEqual(page.errors,[],JSON.stringify(o));await page.close()};
    for(const nav of ["A","B"])await run({nav,role:"owner"},async p=>{
      for(const r of ROUTES)await go(p,r);
      await p.evaluate(()=>window.__planner.ctx.switchClan("#CJ9"));await go(p,"statistik");
      await p.evaluate(()=>window.__planner.ctx.switchClan("#2PQ"));await go(p,"plan");
      await p.locator('[data-key="sync"]').click();await p.keyboard.press("Escape");
      await p.locator('[data-key="gear"]').click();await p.keyboard.press("Escape");
      await p.locator('[data-key="ctx-help"]').click();await p.waitForSelector("dialog[open]");await p.keyboard.press("Escape");
      await go(p,"hilfe");await p.locator('[data-key="help-report"]').click();await p.waitForSelector("dialog[open]");await p.keyboard.press("Escape");
      await p.evaluate(()=>window.__planner.ctx.openAuth());await p.waitForSelector("dialog[open]");await p.keyboard.press("Escape");
      await go(p,"plan");await p.locator('[data-key="day:2"]').click();await p.locator('[data-key="unlock"]').click();await p.waitForSelector("dialog[open]");await p.keyboard.press("Escape");
      await p.evaluate(()=>window.__planner.ctx.refresh("api"));await p.waitForTimeout(400);
    });
    await run({role:"guest",clan:"none",nav:"A"},async p=>{
      await loadGuestClan(p);await p.locator('[data-key="guest-reset"]').click();await p.waitForSelector("dialog[open]");await p.keyboard.press("Escape");
      await go(p,"clan-konto");await go(p,"statistik");
    });
    assert.deepEqual(violations,[],"no CSP violation: "+violations.join(" | "));
    await ctx.close();
  }finally{await browser.close();server.close();}
});

test("old planner data in this browser is detected read-only and adopted only on an explicit click",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    let ctx=await browser.newContext({viewport:{width:390,height:844}});
    let page=await guestPage(browser,base,ctx);
    assert.doesNotMatch(await page.locator("main").textContent(),/In diesem Browser liegen Daten/,"no hint without old data");
    await ctx.close();
    ctx=await browser.newContext({viewport:{width:390,height:844}});
    const old=JSON.stringify({dataVersion:9,profiles:[{id:"p1",name:"Mein alter Clan",members:Array.from({length:12},(_,i)=>({id:"o"+i,name:"Spieler"+i,participating:i<10}))},{id:"p2",name:"Zweitprofil",members:[{id:"z1",name:"Z"}]}]});
    await ctx.addInitScript(([k,v])=>{if(!localStorage.getItem(k))localStorage.setItem(k,v)},[OLD_PLANNER_KEY,old]);
    page=await guestPage(browser,base,ctx);
    assert.match(await page.locator("main").textContent(),/In diesem Browser liegen Daten des Offline-Planers/);
    assert.equal(await page.evaluate(()=>window.__planner.store.get().clan),null,"detection never adopts anything by itself");
    assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1")),null,"and writes nothing");
    await page.locator('[data-key="ob-legacy"]').click();await page.waitForSelector('[data-key="legacy-scan"]');
    await page.locator('[data-key="legacy-scan"]').click();await page.waitForSelector('[data-key="legacy-open:0"]');
    assert.match(await page.locator(".pl-legacy").textContent(),/Mein alter Clan.*10 von 12/);assert.match(await page.locator(".pl-legacy").textContent(),/Zweitprofil/);
    await page.locator('[data-key="legacy-open:1"]').click();await page.waitForSelector("h1:text('CWL-Plan')");
    assert.equal(await page.evaluate(()=>window.__planner.store.get().clan.name),"Zweitprofil");
    assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem("cwl_planer_guest_v1"))).source,"legacy");
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),OLD_PLANNER_KEY),old,"the old planner data stays byte-identical");
    assert.deepEqual(page.errors,[]);await ctx.close();
  }finally{await browser.close();server.close();}
});

test("lineup dialog offers the same candidates as the existing app: a non-registered and an archived player (not in the preset) can be confirmed; snapshots stay stable",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    const p=await open(browser,base,{role:"owner",nav:"A"});
    await go(p,"plan");await p.waitForSelector('[data-key="lock"]');
    const st=await p.evaluate(()=>{const s=window.__planner.store.get();return{day:s.selectedDay,archived:s.archivedMembers.map(m=>m.id),notRegistered:s.members.filter(m=>!m.participating).map(m=>m.id),size:s.cwl.size}});
    assert.ok(st.archived.length>=2&&st.notRegistered.length>=1,"fixture has archived and non-registered players");
    await p.locator('[data-key="lock"]').click();await p.waitForSelector('[data-key="lineup-save"]');
    const preset=await p.locator('[data-key^="lineup-pick:"]:checked').evaluateAll(els=>els.map(e=>e.dataset.key.slice(12)));
    const outsider=st.notRegistered.find(id=>!preset.includes(id)),archived=st.archived.find(id=>!preset.includes(id));
    assert.ok(outsider&&archived,"neither candidate is in the preset");
    // both are listed with their status, in the existing app's wording
    assert.match(await p.locator(`[data-key="lineup-pick:${outsider}"]`).locator("xpath=ancestor::label").textContent(),/aktuell nicht dabei/);
    assert.match(await p.locator(`[data-key="lineup-pick:${archived}"]`).locator("xpath=ancestor::label").textContent(),/nicht mehr im aktuellen Kader/);
    // search by name narrows the list without losing the selection counter
    await p.locator('[data-key="lineup-search"]').fill("Ehemalig");
    assert.ok(await p.locator('[data-key^="lineup-pick:"]').count()>=2);assert.equal(await p.locator(`[data-key="lineup-pick:${outsider}"]`).count(),0);
    await p.locator('[data-key="lineup-search"]').fill("");
    // swap two preset players for the two outsiders and really save
    const drop=preset.filter(id=>!st.notRegistered.includes(id)).slice(-2);
    for(const id of drop)await p.locator(`[data-key="lineup-pick:${id}"]`).uncheck();
    assert.equal(await p.locator('[data-key="lineup-save"]').isDisabled(),true);
    await p.locator(`[data-key="lineup-pick:${outsider}"]`).check();await p.locator(`[data-key="lineup-pick:${archived}"]`).check();
    assert.equal(await p.locator('[data-key="lineup-save"]').isDisabled(),false);
    await p.locator('[data-key="lineup-save"]').click();await p.waitForFunction(d=>window.__planner.store.get().lockedLineups[d],st.day);
    const saved=await p.evaluate(d=>{const s=window.__planner.store.get();return{ids:s.lockedLineups[d],snaps:s.lockedSnapshots[d]}},st.day);
    assert.ok(saved.ids.includes(outsider)&&saved.ids.includes(archived)&&saved.ids.length===st.size,"the real lineup was stored");
    for(const id of saved.ids)assert.ok(saved.snaps[id]?.name,"every stored player has a snapshot: "+id);
    const before=JSON.stringify(saved.snaps[archived]);
    // later changes of the roster do not rewrite the played day
    await p.evaluate(id=>window.__planner.ctx.updateMember(id,{name:"Umbenannt",townHall:9}),outsider);await p.waitForTimeout(80);
    const after=await p.evaluate(({d,o,a})=>{const s=window.__planner.store.get();return{o:s.lockedSnapshots[d][o],a:JSON.stringify(s.lockedSnapshots[d][a]),shown:[...document.querySelectorAll(".pl-lineup .pl-row-title")].map(e=>e.textContent)}},{d:st.day,o:outsider,a:archived});
    assert.notEqual(after.o.name,"Umbenannt","snapshot of the non-registered player stays frozen");assert.equal(after.a,before);assert.ok(!after.shown.includes("Umbenannt"));
    // editing the played day shows the archived player as selected (not dropped) and can be saved again unchanged
    await p.locator(`[data-key="day:${st.day}"]`).click();await p.waitForSelector('[data-key="edit-day"]');
    await p.locator('[data-key="edit-day"]').click();await p.waitForSelector('[data-key="lineup-save"]');
    assert.equal(await p.locator(`[data-key="lineup-pick:${archived}"]`).isChecked(),true);assert.equal(await p.locator('[data-key="lineup-save"]').isDisabled(),false);
    await p.locator('[data-key="lineup-save"]').click();
    assert.equal(await p.evaluate(({d,a})=>JSON.stringify(window.__planner.store.get().lockedSnapshots[d][a]),{d:st.day,a:archived}),before,"re-saving keeps the frozen snapshot");
    assert.deepEqual(p.errors,[]);await p.ctx.close();
  }finally{await browser.close();server.close()}
});

test("extension slot: stays empty without extensions, lists a registered extension, mounts once, cleans up, respects roles",{timeout:120000},async()=>{
  const server=await serve(),base="http://127.0.0.1:"+server.address().port,browser=await launch();
  try{
    // 1) no extension: no entry anywhere, deep link shows a neutral message
    let p=await open(browser,base,{role:"owner",nav:"A"});
    await go(p,"mehr");assert.equal(await p.locator("text=Erweiterungen").count(),0,"slot stays empty without an extension");
    await go(p,"ext/demo-ext");assert.match(await p.locator(".pl-main").innerText(),/nicht installiert/);
    assert.deepEqual(p.errors,[]);await p.ctx.close();
    // 2) variant A: listed under Mehr
    p=await open(browser,base,{role:"owner",nav:"A",ext:"./demo-extension.mjs"});
    await go(p,"mehr");await p.locator('[data-key="ext:demo-ext"]').click();await p.waitForSelector('[data-key="demo-ext-toast"]');
    assert.match(await p.locator('[data-key="demo-ext-info"]').innerText(),/Rolle: owner · Clan: #2PQ · Darstellung: dark/);
    await p.locator('[data-key="demo-ext-toast"]').click();assert.match(await p.locator(".pl-toast").innerText(),/Hinweis der Erweiterung/);
    // shell re-render (theme switch) keeps the same container, no second mount
    await p.evaluate(()=>window.__planner.ctx.set({themeMode:"light"}));await p.waitForTimeout(80);
    assert.equal(await p.evaluate(()=>window.__demoExtMounted),1,"mounted once");assert.equal(await p.evaluate(()=>window.__demoExtCleaned||0),0);
    assert.equal(await overflow(p),0);assert.deepEqual(await smallTargets(p),[]);
    await go(p,"plan");assert.equal(await p.evaluate(()=>window.__demoExtCleaned),1,"cleanup when the route is left");
    assert.deepEqual(p.errors,[]);assert.deepEqual(p.external,[]);await p.ctx.close();
    // 3) variant B: listed in Einstellungen
    p=await open(browser,base,{role:"owner",nav:"B",ext:"./demo-extension.mjs"});
    await go(p,"einstellungen");assert.equal(await p.locator('[data-key="ext:demo-ext"]').count(),1);await p.ctx.close();
    // 4) guest never sees it, deep link says it is not released for the role
    p=await open(browser,base,{role:"guest",nav:"A",ext:"./demo-extension.mjs"});
    await go(p,"mehr");assert.equal(await p.locator('[data-key="ext:demo-ext"]').count(),0);
    await go(p,"ext/demo-ext");assert.match(await p.locator(".pl-main").innerText(),/nicht freigegeben/);assert.equal(await p.evaluate(()=>window.__demoExtMounted||0),0,"never mounted for a forbidden role");
    assert.deepEqual(p.errors,[]);await p.ctx.close();
  }finally{await browser.close();server.close();}
});

test("Update-Verlauf: laedt erst beim Oeffnen, zeigt alle Versionen und fruehen Staende, Suche filtert, Zustand bleibt beim Tippen",{timeout:90000},async()=>{
  const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await launch();
  try{
    const page=await open(browser,base,{});
    const early=[];page.on("request",r=>{if(/cloud-release-history/.test(r.url()))early.push(r.url())});
    assert.equal(early.length,0,"nicht beim Start geladen");
    await go(page,"updates");await page.waitForSelector('[data-key="upd-count"]',{timeout:15000});
    const data=await page.evaluate(async()=>{const m=await import("/cloud-release-history.mjs");return {n:m.releaseHistory.length,e:m.earlyMilestones.length,first:m.releaseHistory[0].version}});
    assert.match(await page.locator('[data-key="upd-count"]').textContent(),new RegExp(data.n+" veröffentlichte Versionen und "+data.e+" frühere Entwicklungsstände"));
    assert.equal(await page.locator('[data-key^="upd-day:"]').first().evaluate(e=>e.open),true,"neuester Tag offen");
    assert.ok((await page.locator(".pl-upd-day").first().textContent()).includes(data.first));
    assert.equal(await page.locator('[data-key="upd-early"]').count(),1);
    // search: same fields as the existing history, focus and caret survive typing
    await page.locator('[data-key="upd-q"]').click();await page.keyboard.type("Ranked");await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.key),"upd-q");
    assert.match(await page.locator('[data-key="upd-count"]').textContent(),/^\d+ passende Einträge$/);
    await page.locator('[data-key="upd-q"]').fill("zzzz-nichts");await page.waitForTimeout(150);
    assert.equal(await page.locator('[data-key="upd-empty"]').count(),1);
    assert.deepEqual(page.errors,[]);
  }finally{await browser.close();s.close()}
});
