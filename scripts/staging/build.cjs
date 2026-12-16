"use strict";
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const target="https://pstthfgrkoklqstyftnx.supabase.co";
const origin="https://cwl-planer-staging.aurallilac1.chatgpt.site";
const out=process.argv[2];
execFileSync(process.execPath,[path.resolve(__dirname,"../build_clashperk_staging_preview.cjs"),out],
 {env:{...process.env,CWL_STAGING_SUPABASE_URL:target,CWL_STAGING_STRATEGIC:"false"}});
function edit(file,from,to){
 const p=path.join(out,file),s=fs.readFileSync(p,"utf8");
 if(s.split(from).length!==2)throw Error("Staging anchor changed: "+file);
 fs.writeFileSync(p,s.replace(from,()=>to));
}
const policy=["default-src 'none'","script-src 'self' 'unsafe-inline' https://esm.sh",
 "style-src 'self' 'unsafe-inline'","img-src 'self' data: blob:","font-src 'self' data:",
 "manifest-src 'self'","worker-src 'self' blob:","form-action 'none'","base-uri 'none'",
 "connect-src 'self' "+target+"/rest/v1/ "+target+"/auth/v1/token "+target+"/auth/v1/user "+
 target+"/auth/v1/logout "+target.replace("https:","wss:")+"/realtime/v1/"].join("; ");
edit("cloud-app.html","<head>",`<head>
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">
<script>if(location.origin!=="${origin}")location.replace("about:blank");</script>`);
edit("cloud-sync.mjs","const sb=createClient",`if(location.origin!=="${origin}")throw Error("Falsche Testadresse");
const sb=createClient`);
edit("cloud-sync.mjs","detectSessionInUrl:true","detectSessionInUrl:false,storageKey:'cwl-staging-auth-v1'");
edit("cloud-sync.mjs",'const $=id=>',`for(const action of ["signUp","resetPasswordForEmail","updateUser"])
 sb.auth[action]=async()=>({data:{},error:new Error("In der Testumgebung gesperrt")});
const $=id=>`);
fs.writeFileSync(path.join(out,"index.html"),'<!doctype html><meta charset=utf-8><title>CWL TEST</title><meta http-equiv="refresh" content="0;url=./cloud-app.html"><a href="./cloud-app.html">CWL TEST öffnen</a>');
for(const file of fs.readdirSync(out)){
 if(file.endsWith(".png"))continue;
 const src=fs.readFileSync(path.join(out,file),"utf8");
 if(/yjldnvfwposfwmzmcsow|sb_secret_|smolmig\.github\.io/i.test(src)||
 [...src.matchAll(/sb_publishable_[\w-]+/g)].some(([k])=>k!==process.env.CWL_STAGING_PUBLISHABLE_KEY))
 throw Error("Unexpected production or key reference: "+file);
}
