const {test}=require("node:test");const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");const g=require(path.join(root,"scripts/staging/migrate/guard.cjs"));
const T="pstthfgrkoklqstyftnx",L="yjldnvfwposfwmzmcsow";
test("Verbindungs-URL: nur Test-Projekt",()=>{
 assert.equal(g.checkDbUrl(`postgres://postgres.${T}:x@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`).kind,"pooler");
 assert.equal(g.checkDbUrl(`postgresql://postgres:x@db.${T}.supabase.co:5432/postgres`).kind,"direct");
 for(const bad of [`postgres://postgres.${L}:x@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`,`postgres://postgres:x@db.${L}.supabase.co:5432/postgres`,
  `postgres://postgres.${T}.${L}:x@h.pooler.supabase.com/postgres`,`postgres://postgres.${T}:x@evil.example/postgres`,`postgres://postgres:x@db.${T}.evil.example/postgres`,
  `postgres://postgres.${T}:x@h.pooler.supabase.com/other`,`https://db.${T}.supabase.co/postgres`,"kaputt",`postgres://postgres.abcdefghijklmnopqrst:x@h.pooler.supabase.com/postgres`])
  assert.throws(()=>g.checkDbUrl(bad),undefined,bad.replace(/:x@/,":***@"));
});
function pack(){const d=fs.mkdtempSync(path.join(os.tmpdir(),"mig-"));execFileSync(process.execPath,[path.join(root,"scripts/staging/migrate/package.cjs"),d]);return d;}
test("Paket + Manifest gültig; Manipulation und Fremddateien werden abgelehnt",t=>{
 const d=pack();t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 assert.ok(g.loadManifest(d).length>=1);
 const f=fs.readdirSync(d).find(x=>x.endsWith(".sql"));
 fs.appendFileSync(path.join(d,f),"\n-- x");assert.throws(()=>g.loadManifest(d),/Prüfsumme weicht ab/);
 fs.writeFileSync(path.join(d,f),fs.readFileSync(path.join(root,"scripts/staging/migrations",f)));g.loadManifest(d);
 fs.writeFileSync(path.join(d,"0099_extra.sql"),"select 1");assert.throws(()=>g.loadManifest(d),/nicht im Manifest/);
});
test("Gefährliche/produktionsnahe Inhalte werden abgelehnt",t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),"mig-"));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const cases={"0001_a.sql":`select 'cwl_staging_pstthfgrkoklqstyftnx'; -- ${L}`,"0002_a.sql":"select 'cwl_staging_pstthfgrkoklqstyftnx'; alter role postgres with superuser","0003_a.sql":"drop schema public cascade -- cwl_staging_pstthfgrkoklqstyftnx","0004_a.sql":"select 1","0005_a.sql":"begin;\nselect 'cwl_staging_pstthfgrkoklqstyftnx';\ncommit;"};
 for(const [n,c] of Object.entries(cases)){
  for(const f of fs.readdirSync(d))fs.rmSync(path.join(d,f));
  fs.writeFileSync(path.join(d,n),c);fs.writeFileSync(path.join(d,"manifest.json"),JSON.stringify({project:T,migrations:[{name:n,sha256:g.sha(Buffer.from(c))}]}));
  assert.throws(()=>g.loadManifest(d),/abgelehnt|Staging-Marker/,n);
 }
 fs.writeFileSync(path.join(d,"manifest.json"),JSON.stringify({project:L,migrations:[]}));assert.throws(()=>g.loadManifest(d),/Test-Projekt/);
});
test("Runner bricht ohne gültige URL ab und gibt keine Verbindung aus",t=>{
 const d=pack();t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 for(const url of [undefined,`postgres://postgres.${L}:geheim123@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`]){
  const r=require("node:child_process").spawnSync(process.execPath,[path.join(root,"scripts/staging/migrate/apply.cjs"),d,"apply"],{encoding:"utf8",env:{...process.env,TEST_DB_URL:url||""}});
  assert.notEqual(r.status,0);assert.doesNotMatch(r.stdout+r.stderr,/geheim123/);
 }
});
test("Workflow: nur manuell, nur main, geschützte Environment, kein Produktionsbezug",()=>{
 const w=fs.readFileSync(path.join(root,"scripts/staging/migrate/test-repo/migrate.yml"),"utf8");
 assert.match(w,/workflow_dispatch/);assert.doesNotMatch(w,/pull_request|push:|schedule:|pull_request_target/);
 assert.match(w,/environment: staging-test/);assert.match(w,/github\.ref == 'refs\/heads\/main'/);
 assert.match(w,/contents: read/);assert.doesNotMatch(w,new RegExp(L));
 assert.match(w,/TEST_DB_URL: \$\{\{ secrets\.TEST_DB_URL \}\}/);
});
test("Bündel-Skript: eine Transaktion, dry-run endet mit rollback, apply mit commit",()=>{
 const p=[{name:"0001_a.sql",sha256:"a".repeat(64)},{name:"0002_b.sql",sha256:"b".repeat(64)}];
 const d=g.buildScript(p,"dry-run","/m"),a=g.buildScript(p,"apply","/m");
 assert.match(d,/^\\set ON_ERROR_STOP on\nbegin;/);
 assert.equal((d.match(/^begin;$/mg)||[]).length,1);assert.doesNotMatch(d,/commit;/);assert.match(d.trim(),/rollback;$/);
 assert.match(a.trim(),/commit;$/);assert.doesNotMatch(a,/rollback;/);
 assert.ok(d.indexOf("\\i /m/0001_a.sql")<d.indexOf("\\i /m/0002_b.sql"));
 assert.throws(()=>g.buildScript([{name:"x;drop.sql",sha256:"a".repeat(64)}],"apply","/m"));
 assert.throws(()=>g.buildScript(p,"foo","/m"));
});
test("Workflow: Probelauf läuft immer vor apply",()=>{
 const w=fs.readFileSync(path.join(root,"scripts/staging/migrate/test-repo/migrate.yml"),"utf8");
 assert.ok(w.indexOf("migrate/apply.cjs migrations dry-run")<w.indexOf("migrate/apply.cjs migrations apply"));
 assert.match(w,/if: inputs\.mode == 'apply'/);
});
test("Aus Produkt-Migrationen erzeugte TEST-Migrationen sind aktuell, ohne Transaktionssteuerung und mit Marker-Schutz",()=>{
 const r=require("node:child_process").spawnSync(process.execPath,[path.join(root,"scripts/staging/migrate/product-migration.cjs"),"--check"],{encoding:"utf8"});
 assert.equal(r.status,0,r.stderr);
 for(const f of ["0003_clashperk_cwl_ambiguity_v2.sql","0004_import_baseline.sql"]){
  const t=fs.readFileSync(path.join(root,"scripts/staging/migrations",f),"utf8");
  assert.doesNotMatch(t,/^\s*(begin|commit|rollback)\s*;/im,f);assert.match(t,/rotate_logins\(\)/,f);
 }
 const gen=fs.readFileSync(path.join(root,"scripts/staging/migrations/0003_clashperk_cwl_ambiguity_v2.sql"),"utf8");
 assert.ok(gen.includes("create or replace function private.cwl_cp_check_links"),"Funktionskörper übernommen");
});
