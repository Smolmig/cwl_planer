// External, read-only guest checks. No credentials, account changes or import.
const {chromium,webkit}=require("playwright");
const assert=require("node:assert/strict");
const origin=require("./origin.cjs").stagingOrigin();
(async()=>{
 const engine={chromium,webkit}[process.env.ENGINE];
 const browser=await engine.launch();
 try{
  const context=await browser.newContext();
  const response=await context.request.get(origin+"/stand.json",{maxRedirects:0});
  assert.equal(response.status(),200);
  const build=await response.json();
  assert.match(build.app,/^[a-f0-9]{40}$/);
  if(build.origin)assert.equal(build.origin,origin);
  if(process.env.CWL_STAGING_HOST==="github"){
   assert.equal(build.origin,origin);
   assert.match(process.env.EXPECTED_APP||"",/^[a-f0-9]{40}$/);
  }
  if(process.env.EXPECTED_APP)assert.equal(build.app,process.env.EXPECTED_APP);
  console.log("App",build.app,"Schema",build.stagingSchema);
  const sync=await context.request.get(origin+"/cloud-sync.mjs",{maxRedirects:0});
  assert.equal(sync.status(),200);
  const apikey=(await sync.text()).match(/sb_publishable_[a-zA-Z0-9_-]+/)[0];
  const base="https://pstthfgrkoklqstyftnx.supabase.co";
  const api=async(path,data)=>context.request.fetch(base+path,{method:data?"POST":"GET",headers:{apikey},data,maxRedirects:0,timeout:10000});
  const settings=await api("/auth/v1/settings");
  assert.equal(settings.status(),200);
  const config=await settings.json();
  assert.ok(config.external.email);
  console.log("Email enabled. GoTrue disable_signup:",config.disable_signup);
  const profiles=await api("/rest/v1/cwl_cloud_profiles?select=clan_id&limit=1");
  assert.ok([401,403].includes(profiles.status())||profiles.status()===200&&(await profiles.json()).length===0);
  if(build.app==="227fb78fdee202693110126c32bfe2614220676a"){
   const denied=await api("/rest/v1/rpc/cwl_clashperk_batch",{p_clan:"00000000-0000-4000-8000-000000000001",p_payload:{},p_revision:null});
   assert.ok([401,403,404].includes(denied.status()));
  }
  const page=await context.newPage();
  const unexpected=new Set(),errors=[];
  page.on("pageerror",e=>errors.push(e.name));
  page.on("request",r=>{
   const url=new URL(r.url());
   if(["http:","https:"].includes(url.protocol)&&
    ![origin,"https://esm.sh","https://pstthfgrkoklqstyftnx.supabase.co"].includes(url.origin))
    unexpected.add(url.hostname);
  });
  await page.goto(origin+"/cloud-app.html",{waitUntil:"load"});
  assert.equal(new URL(page.url()).origin,origin);
  await page.locator("#cwl-staging-watermark").waitFor({state:"visible"});
  await page.waitForFunction(()=>!!navigator.serviceWorker?.controller,null,{timeout:20000});
  for(const width of [320,390,430,768,1440,2560]){
   await page.setViewportSize({width,height:844});
   await page.waitForTimeout(200);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await page.reload({waitUntil:"load"});
  assert.equal(await page.evaluate(async()=> (await caches.keys()).length),0);
  if(build.app==="227fb78fdee202693110126c32bfe2614220676a")await require("./verify-files.cjs")(page);
  assert.deepEqual([...unexpected],[]);
  assert.deepEqual(errors,[]);
  console.log("Guest, six widths, service worker and reload passed");
 }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
