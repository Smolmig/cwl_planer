// External, read-only guest checks. No credentials, account changes or import.
const {chromium,webkit}=require("playwright");
const assert=require("node:assert/strict");
const origin="https://cwl-planer-staging.aurallilac1.chatgpt.site";
(async()=>{
 const engine={chromium,webkit}[process.env.ENGINE];
 const browser=await engine.launch();
 try{
  const context=await browser.newContext();
  const response=await context.request.get(origin+"/stand.json",{maxRedirects:0});
  assert.equal(response.status(),200);
  const build=await response.json();
  assert.match(build.app,/^[a-f0-9]{40}$/);
  console.log("App",build.app,"Schema",build.stagingSchema);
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
  assert.deepEqual([...unexpected],[]);
  assert.deepEqual(errors,[]);
  console.log("Guest, six widths, service worker and reload passed");
 }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
