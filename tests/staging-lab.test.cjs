const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const lab=fs.readFileSync(path.join(root,"scripts/staging/lab/lab.sql"),"utf8");
const ui=fs.readFileSync(path.join(root,"scripts/staging/lab/cwl-test-lab.mjs"),"utf8");

test("TEST-Labor ist nirgends im LIVE-Quellpfad enthalten",()=>{
 const rootFiles=fs.readdirSync(root).filter(f=>/\.(html|mjs|js|cjs|css|json|webmanifest)$/.test(f));
 for(const f of rootFiles)assert.doesNotMatch(fs.readFileSync(path.join(root,f),"utf8"),/cwl_lab_|cwl-test-lab|__cwlStagingSb|cwl_staging_pstthf/,f);
 for(const f of fs.readdirSync(path.join(root,"supabase/migrations")))
  assert.doesNotMatch(fs.readFileSync(path.join(root,"supabase/migrations",f),"utf8"),/cwl_lab_|lab_admins|cwl_staging_pstthf/,f);
 assert.equal(fs.existsSync(path.join(root,"cwl-test-lab.mjs")),false);
});
test("Staging-Bundle enthält das Labor, geprüft gegen Origin und Testprojekt",t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lab-bundle-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=path.join(dir,"dist");
 execFileSync(process.execPath,["scripts/staging/build.cjs",out],{cwd:root,env:{...process.env,CWL_OFFLINE_TEST:"1",CWL_STAGING_PUBLISHABLE_KEY:"sb_publishable_synthetic_test_1234567890"}});
 assert.match(fs.readFileSync(path.join(out,"cloud-app.html"),"utf8"),/<script type="module" src="\.\/cwl-test-lab\.mjs"><\/script>/);
 assert.match(fs.readFileSync(path.join(out,"cloud-sync.mjs"),"utf8"),/window\.__cwlStagingSb=sb;/);
 const m=fs.readFileSync(path.join(out,"cwl-test-lab.mjs"),"utf8");
 assert.match(m,/location\.origin!==ORIGIN/);
 assert.doesNotMatch(m,/yjldnvfwposfwmzmcsow|smolmig\.github\.io|sb_secret_|service_role/);
});
test("Lab-UI verwendet kein innerHTML und keine Kennwörter",()=>{
 assert.doesNotMatch(ui,/innerHTML|outerHTML|insertAdjacentHTML|eval\(|password|passphrase/i);
});
test("Lab-SQL: jede öffentliche Funktion fail-closed, nur authenticated, Register ohne Auth/Rollen",()=>{
 assert.match(lab,/Missing staging marker/);
 const fns=[...lab.matchAll(/create or replace function public\.(cwl_lab_\w+)/g)].map(m=>m[1]);
 assert.ok(fns.length>=9);
 for(const f of fns){
  assert.ok(lab.includes(`'${f}(`),`${f} fehlt in der Rechtevergabe`);
  if(f!=="cwl_lab_whoami"){
   const body=lab.split(`create or replace function public.${f}`)[1].split("end $$;")[0];
   assert.match(body,/lab_guard\(/,f);
  }
 }
 assert.match(lab,/revoke all on function public\.%s from public,anon,service_role/);
 assert.doesNotMatch(lab,/delete from auth\.|truncate (public|auth)|drop (table|schema)/i);
 const reg=lab.split("insert into cwl_staging_pstthfgrkoklqstyftnx.lab_registry")[1].split("do $$")[0];
 assert.doesNotMatch(reg,/cwl_clan_memberships|cwl_clan_invites|cwl_access_blocks|cwl_clans'/);
 assert.match(lab,/p_confirm_name is distinct from nm/);
 assert.match(lab,/pg_advisory_xact_lock/);
 assert.match(lab,/Daten haben sich seit der Vorschau geändert/);
});
test("Clash-Sync: Edge-Funktion und SQL sind fail-closed und nur für Praxisclans",()=>{
 const fn=fs.readFileSync(path.join(root,"scripts/staging/lab/functions/coc-lab-sync/index.ts"),"utf8");
 const sql=fs.readFileSync(path.join(root,"scripts/staging/lab/lab-sync.sql"),"utf8");
 assert.match(fn,/pstthfgrkoklqstyftnx\\\.supabase\\\.co/);
 assert.match(fn,/cwl_lab_sync_begin/);
 assert.doesNotMatch(fn,/yjldnvfwposfwmzmcsow|console\.log|sb_secret/);
 assert.match(fn,/redirect:"error"/);
 assert.match(sql,/lab_guard\(p_clan\)/);assert.match(sql,/60 seconds/);
 assert.match(sql,/grant execute on function public\.cwl_lab_sync_finish\(uuid,boolean,jsonb\) to service_role/);
 assert.doesNotMatch(sql,/grant execute[^;]*cwl_lab_sync_finish[^;]*authenticated/);
});
test("install-pending.sql ist aktuell, atomar und nur für das Testprojekt",()=>{
 const d=p=>fs.readFileSync(path.join(root,"scripts/staging/lab",p),"utf8");
 const b=d("install-pending.sql");
 assert.ok(b.includes(d("lab-sim.sql"))&&b.includes(d("probe-sim.sql")),"bundle-pending.sh erneut ausführen");
 assert.match(b,/^[^\n]*\n[^\n]*\nbegin;/);assert.match(b.trim(),/commit;$/);
 assert.match(b,/Missing staging marker/);
 assert.doesNotMatch(b,/yjldnvfwposfwmzmcsow|service_role\s+key|sb_secret_/);
 assert.match(b,/PROBE_OK/);
});
test("Migration 0001 entspricht lab-sim.sql + probe-sim.sql",()=>{
 const d=p=>fs.readFileSync(path.join(root,p),"utf8");
 const m=d("scripts/staging/migrations/0001_lab_sim_ci.sql");
 assert.ok(m.includes(d("scripts/staging/lab/lab-sim.sql"))&&m.includes(d("scripts/staging/lab/probe-sim.sql")),"bundle-pending.sh erneut ausführen");
 assert.doesNotMatch(m,/^begin;|^commit;/m);
});
