"use strict";
// Renders representative app-shell views with SYNTHETIC data and writes PNGs. Usage:
//   node scripts/planner-ui-evidence.cjs <outDir>      (CWL_TEST_BROWSER=chromium|webkit|firefox)
// Read-only static server, no external traffic. Emulation only - not a real-device check.
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const pw=require("playwright");
const engine=pw[process.env.CWL_TEST_BROWSER||"chromium"];
const root=path.resolve(__dirname,"..");
const out=path.resolve(process.argv[2]||"planner-ui-screenshots");
fs.mkdirSync(out,{recursive:true});
const TYPES={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"};
const NOW=Date.UTC(2026,11,17,20,0);
function serve(){return new Promise(r=>{const s=http.createServer((q,res)=>{const n=decodeURIComponent((q.url||"/").split("?")[0]);const f=path.join(root,n);
  if(!/^\/(planner-ui\/[a-z0-9\/-]+\.(mjs|css|html)|cwl-planning-core\.js|cwl-plan-rules\.js|cwl-stats-core\.mjs)$/.test(n)||!fs.existsSync(f)){res.writeHead(404);return res.end()}
  res.writeHead(200,{"content-type":TYPES[path.extname(f)]+"; charset=utf-8"});res.end(fs.readFileSync(f))});s.listen(0,"127.0.0.1",()=>r(s))})}
const SHOTS=[
 // [file, params, hash, width, height, theme, action]
 ["a-plan",{nav:"A"},"plan",390,844,"dark"],["a-kader",{nav:"A"},"kader",390,844,"dark"],["a-einsaetze",{nav:"A"},"einsaetze",390,844,"dark"],["a-statistik",{nav:"A"},"statistik",390,844,"dark"],
 ["a-mehr",{nav:"A"},"mehr",390,844,"dark"],["a-konto",{nav:"A"},"clan-konto",390,844,"dark"],["a-einstellungen",{nav:"A"},"einstellungen",390,844,"dark"],["a-hilfe",{nav:"A"},"hilfe",390,844,"dark"],
 ["b-tools",{nav:"B"},"clan-tools",390,844,"dark"],["b-goldpass",{nav:"B"},"clan-tools/goldpass",390,844,"dark"],["b-verwaltung",{nav:"B"},"clan-tools/verwaltung",390,844,"dark"],["b-plan",{nav:"B"},"plan",390,844,"dark"],
 ["guest-onboarding",{nav:"A",role:"guest",clan:"none"},"plan",390,844,"dark"],["guest-plan",{nav:"A",role:"guest"},"plan",390,844,"dark"],["guest-statistik",{nav:"A",role:"guest"},"statistik",390,844,"dark"],["provisional",{nav:"A",size:"unconfirmed"},"plan",390,844,"dark"],
 ["light-plan",{nav:"A"},"plan",390,844,"light"],["light-statistik",{nav:"A"},"statistik",390,844,"light"],["light-mehr",{nav:"A"},"mehr",390,844,"light"],["light-kader",{nav:"A"},"kader",390,844,"light"],
 ["lineup-dialog",{nav:"A"},"plan",390,844,"dark",async p=>{await p.locator('[data-key="lock"]').click();await p.waitForSelector('[data-key="lineup-save"]')}],["d-lineup-dialog-light",{nav:"A"},"plan",1440,900,"light",async p=>{await p.locator('[data-key="lock"]').click();await p.waitForSelector('[data-key="lineup-save"]')}],
 ["sync-popover",{nav:"A"},"plan",390,844,"dark",async p=>{await p.locator('[data-key="sync"]').click()}],["gear-menu",{nav:"A"},"plan",390,844,"dark",async p=>{await p.locator('[data-key="gear"]').click()}],
 ["clan-switch",{nav:"A"},"plan",390,844,"dark",async p=>{await p.locator('[data-key="clanchip"]').click()}],["report",{nav:"A"},"hilfe",390,844,"dark",async p=>{await p.locator('[data-key="help-report"]').click();await p.locator('[data-key="report-text"]').fill("Die Statistik lädt nicht.")}],
 ["stats-error",{nav:"A",stats:"error"},"statistik",390,844,"dark"],["stats-loading",{nav:"A",stats:"loading"},"statistik",390,844,"dark"],
 ["d-a-plan",{nav:"A"},"plan",1440,900,"dark"],["d-a-kader",{nav:"A"},"kader",1440,900,"dark"],["d-a-statistik",{nav:"A"},"statistik",1440,900,"dark"],["d-a-mehr",{nav:"A"},"mehr",1440,900,"dark"],
 ["d-b-tools",{nav:"B"},"clan-tools",1440,900,"dark"],["d-b-goldpass",{nav:"B"},"clan-tools/goldpass",1440,900,"dark"],["d-konto",{nav:"B"},"clan-konto",1440,900,"dark"],["d-hilfe",{nav:"B"},"hilfe",1440,900,"dark"],
 ["d-light-plan",{nav:"B"},"plan",1440,900,"light"],["d-light-statistik",{nav:"B"},"statistik",1440,900,"light"],["d-onboarding",{role:"guest",clan:"none"},"plan",1440,900,"dark"],["d-einsaetze",{nav:"A"},"einsaetze",1440,900,"dark"],
 ["t-a-plan",{nav:"A"},"plan",768,1024,"dark"],["t-b-statistik",{nav:"B"},"statistik",768,1024,"dark"],["t-a-mehr",{nav:"A"},"mehr",768,1024,"light"],["t-konto",{nav:"A"},"clan-konto",768,1024,"dark"],
 ["u-plan",{nav:"B"},"plan",2560,1200,"dark"],["u-statistik",{nav:"B"},"statistik",2560,1200,"dark"],["u-hilfe",{nav:"A"},"hilfe",2560,1200,"dark"],["u-konto",{nav:"A"},"clan-konto",2560,1200,"dark"],
 ["switch-viewer-plan",{nav:""},"plan",390,844,"dark",async p=>{await p.evaluate(()=>window.__planner.ctx.switchClan("#CJ9"))}],
 ["switch-viewer-stats",{nav:""},"statistik",390,844,"dark",async p=>{await p.evaluate(()=>window.__planner.ctx.switchClan("#CJ9"))}],
 ["d-switch-editor-tools",{nav:""},"clan-tools",1440,900,"dark",async p=>{await p.evaluate(()=>window.__planner.ctx.switchClan("#LQ8"))}],
 ["d-played-lock",{nav:""},"plan",1440,900,"dark",async p=>{await p.locator('[data-key="day:2"]').click()}],
 ["w-plan",{nav:"A"},"plan",320,640,"dark"],["w-statistik",{nav:"B"},"statistik",320,640,"light"],
];
(async()=>{const s=await serve(),base="http://127.0.0.1:"+s.address().port,browser=await engine.launch(engine===pw.chromium?{args:["--no-sandbox"]}:{});
 console.log(engine.name(),browser.version());
 for(const [name,params,hash,w,h,theme,act] of SHOTS){
  const ctx=await browser.newContext({viewport:{width:w,height:h},colorScheme:theme,hasTouch:w<900,deviceScaleFactor:1});
  const p=await ctx.newPage();
  const q=new URLSearchParams({role:"owner",dev:"0",now:String(NOW),delay:"0",theme,...params});
  await p.goto(`${base}/planner-ui/preview.html?${q}#/${hash}`);await p.waitForSelector(".pl-main .pl-page");await p.waitForTimeout(450);
  if(act){await act(p);await p.waitForTimeout(350)}
  await p.screenshot({path:path.join(out,name+".png")});await ctx.close();
 }
 await browser.close();s.close();console.log(SHOTS.length+" screenshots in "+out);})();
