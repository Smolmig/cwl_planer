"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {chromium,webkit}=require("playwright");
const engine=process.env.CWL_TEST_BROWSER==="webkit"?webkit:chromium;
const root=path.join(__dirname,"..");
const read=f=>fs.readFileSync(path.join(root,f),"utf8");
const html=read("cloud-app.html");
const sql=read("supabase/migrations/20261227230000_cwl_management_editor_read.sql");

test("vice migration widens reading only, never writing or viewer access",()=>{
 const code=sql.replace(/--.*$/gm,"");
 assert.doesNotMatch(code,/cwl_is_member|FOR (INSERT|UPDATE|DELETE|ALL)|\bGRANT\b|CREATE POLICY|SECURITY DEFINER/i);
 assert.equal((code.match(/ALTER POLICY \S+ ON \S+\s+USING/g)||[]).length,6);
 assert.equal((code.match(/private\.cwl_can_edit\(/g)||[]).length,8);
});

test("vice sees rules and proposals without any write control; leader keeps them",{timeout:60000},async()=>{
 const browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,""),{waitUntil:"domcontentloaded"});
  await page.addScriptTag({content:read("clan-management-core.js")});await page.addScriptTag({content:read("cwl-plan-rules.js")});
  await page.addScriptTag({content:
   "let owner=false;window.CWLCloud={active:true,isOwner:()=>owner,canReadManagement:()=>true,hasApiClan:()=>true,"+
   "getActiveClanId:()=>'c1',fetchManagementRoster:async()=>({clanId:'c1',checkedAt:Date.now(),reviewDecisions:[],"+
   "members:[{tag:'#2PYL',name:'One',role:'member'}],tenure:[{player_tag:'#2PYL',confirmed_seconds:7200,"+
   "last_observed_at:new Date().toISOString(),observed_visits:2,is_present:true,rank_before_leave:'elder',"+
   "rank_before_leave_at:'2026-11-08T05:00:00Z'}]})};"+
   "function showPlannerView(t){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+t))}"});
  const start=html.indexOf("/* #183: do not reuse the roster import path");
  await page.addScriptTag({content:html.slice(start,html.indexOf('document.querySelector(".more-menu").addEventListener("click"',start))});
  const visit=async()=>{
   await page.evaluate(()=>window.CWLClanManagementView.open());
   await page.waitForFunction(()=>document.getElementById("clanManagementStatus").textContent.includes("Clash zuletzt geprüft"));
   await page.locator('[data-management-source="rank"]').click();
   await page.locator('.clan-management-person[data-player-tag="#2PYL"] details > summary').click();
  };
  await page.evaluate(()=>window.CWLClanManagementView.accessChanged("c1",false));
  await visit();
  assert.equal(await page.locator("#clanManagementReadOnly").isVisible(),true);
  assert.equal(await page.locator('[data-management-section="members"]').isVisible(),false);
  assert.equal(await page.locator("#clanManagementList button").count(),0);
  assert.match(await page.locator("#clanManagementList .review-state").first().textContent(),/Offen/);
  await page.locator('[data-management-section="rules"]').click();
  assert.equal(await page.locator("#clanRuleDays").isDisabled(),true);
  assert.equal(await page.locator("#clanRuleEnabled").isDisabled(),true);
  assert.equal(await page.locator("#clanRulesSave").isVisible(),false);
  // Ownership handed over in the open session: controls come back.
  await page.evaluate(()=>{owner=true;window.CWLClanManagementView.accessChanged("c1",true)});
  await visit();
  assert.equal(await page.locator("#clanManagementReadOnly").isVisible(),false);
  assert.ok(await page.locator("#clanManagementList button").count()>0);
  assert.equal(await page.locator('[data-management-section="members"]').isVisible(),true);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
});
