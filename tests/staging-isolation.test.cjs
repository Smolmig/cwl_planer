const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
test("private staging confines auth, network, PWA and storage",t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"private-cwl-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=path.join(dir,"dist");
 const key="sb_publishable_synthetic_test_1234567890";
 execFileSync(process.execPath,["scripts/staging/build.cjs",out],{env:{...process.env,CWL_OFFLINE_TEST:"1",CWL_STAGING_PUBLISHABLE_KEY:key}});
 const read=name=>fs.readFileSync(path.join(out,name),"utf8");
 const html=read("cloud-app.html"),sync=read("cloud-sync.mjs");
 assert.ok(read("cwl-ranked.css").length>0);
 const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
 assert.ok(html.indexOf(csp)<html.indexOf("<script"));
 assert.match(csp,/default-src 'none'/);
 const urls=csp.split("connect-src 'self' ")[1].split(" ").map(x=>new URL(x));
 assert.deepEqual(urls.map(u=>u.pathname),["/rest/v1/","/auth/v1/token","/auth/v1/user","/auth/v1/logout","/functions/v1/coc-lab-sync",...["coc-clan-members","coc-cwl-status","coc-cwl-strategy-beta","coc-player-profile","coc-member-rule-commit","coc-lab-feed"].map(f=>"/functions/v1/"+f),"/realtime/v1/"]);
 assert.ok(urls.every(u=>u.hostname==="pstthfgrkoklqstyftnx.supabase.co"&&["https:","wss:"].includes(u.protocol)));
 assert.match(sync,/storageKey:'cwl-staging-auth-v1'/);
 assert.match(sync,/detectSessionInUrl:false/);
 assert.match(sync,/if\(location.origin!=="https:\/\/cwl-planer-test\.github\.io"\)throw/);
 assert.match(read("service-worker.js"),/no-store/);
 assert.doesNotMatch(read("service-worker.js"),/caches\.|showNotification/);
 assert.equal(JSON.parse(read("cloud-manifest.webmanifest")).short_name,"CWL TEST");
});
test("wrong key, origin and backend are refused before output",t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"staging-guard-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=path.join(dir,"dist");
 for(const bad of [{CWL_STAGING_ORIGIN:"https://example.invalid"},{CWL_STAGING_SUPABASE_URL:"https://wrong.supabase.co"},{CWL_STAGING_PUBLISHABLE_KEY:"sb_publishable_invalid_test_1234567890"}]){
  assert.throws(()=>execFileSync(process.execPath,["scripts/staging/build.cjs",out],{stdio:"pipe",
   env:{CWL_OFFLINE_TEST:"1",CWL_STAGING_PUBLISHABLE_KEY:"sb_publishable_synthetic_test_1234567890",...bad}}));
  assert.equal(fs.existsSync(out),false);
 }
});

test("GitHub candidate is restricted to the separate organisation origin, not live",t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"github-cwl-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=path.join(dir,"dist"),key="sb_publishable_synthetic_test_1234567890";
 const env={...process.env,CWL_OFFLINE_TEST:"1",CWL_STAGING_HOST:"github",CWL_STAGING_PUBLISHABLE_KEY:key};
 const build=(dest,extra={})=>execFileSync(process.execPath,["scripts/staging/build.cjs",dest],{env:{...env,...extra},stdio:"pipe"});
 build(out);
 const host="https://cwl-planer-test.github.io";
 for(const file of ["cloud-app.html","cloud-sync.mjs","check.mjs"]){
  const src=fs.readFileSync(path.join(out,file),"utf8");
  assert.ok(src.includes(host),file);
  assert.doesNotMatch(src,/smolmig\.github\.io|yjldnvfwposfwmzmcsow|chatgpt\.site/);
 }
 assert.equal(fs.existsSync(path.join(out,".nojekyll")),true);
 for(const bad of [{CWL_STAGING_ORIGIN:"https://smolmig.github.io"},{CWL_STAGING_HOST:"production"},{CWL_STAGING_HOST:"sites"},{CWL_STAGING_ORIGIN:"https://cwl-planer-test.github.io/other"}]){
  const rejected=path.join(dir,"rejected");
  assert.throws(()=>build(rejected,bad));assert.equal(fs.existsSync(rejected),false);
 }
});
