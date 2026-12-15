const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const tick=()=>new Promise(resolve=>setImmediate(resolve));

for(const grind of [true,false])test((grind?"Grind":"CWL")+" single busy status, retry, empty list, dedupe and access change",async t=>{
  const dom=new JSDOM("<main></main>"),old=global.document;
  global.document=dom.window.document;
  t.after(()=>{global.document=old;dom.window.close()});
  const root=document.querySelector("main");
  let ctx={owner:true,clanId:"A",clanTag:"#2PYL"},calls=0,reply,fail;
  const list=()=>new Promise((resolve,reject)=>{calls++;reply=resolve;fail=reject});
  const options={root,getContext:()=>ctx,getProfile:()=>({}),api:list,listSeasons:list};
  const view=grind?(await import("../cwl-activity-campaign-view.mjs")).createActivityCampaignView(options):
    (await import("../cwl-goldpass-view.mjs")).createGoldpassPreview(options);
  view.open();view.open();
  assert.equal(calls,1);
  assert.equal(root.getAttribute("aria-busy"),"true");
  assert.equal(root.querySelectorAll('[role="status"]').length,1);
  assert.match(root.querySelector(".cwl-read-start").textContent,/geladen/);
  fail(Error("offline"));await tick();
  assert.match(root.textContent,/nicht bestätigt|nicht geladen/);
  assert.equal(root.getAttribute("aria-busy"),"false");
  root.querySelector(grind?".grind-owner-toolbar button:last-child":"button").click();
  assert.equal(calls,2);
  reply([]);await tick();
  assert.match(root.textContent,/Noch keine/);
  view.open();
  ctx={...ctx,clanId:"B"};view.accessChanged(ctx);
  reply([]);await tick();
  assert.equal(root.textContent,"");
  ctx.owner=false;
  assert.equal(view.open(),false);
  assert.equal(calls,3);
});
