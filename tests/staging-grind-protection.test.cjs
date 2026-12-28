// Weihnachts-Grind-Schutz (bis 28.12.2026 20:00 MEZ): Alle Grind-/Aktivitäts-/Goldpass-/Raffle-/Collector-/Migrationsdateien des LIVE-Stands v1.74.0
// müssen im Kandidaten byte-identisch sein; neue Migrationen nur aus der geprüften Allowlist und ohne Bezug zu Grind/Aktivität/Raffle/Goldpass.
// Unabhängig von Git-Historie (Prüfsummen-Fixture), daher in CI ohne Tags lauffähig.
const {test}=require("node:test");const assert=require("node:assert/strict");const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=path.resolve(__dirname,"..");const fx=JSON.parse(fs.readFileSync(path.join(__dirname,"fixtures/staging-v1.74.0-protected.json"),"utf8"));
const ALLOWED_NEW_MIGRATIONS=new Set(["20261215220000_clashperk_evidence.sql","20261215220100_clashperk_portable.sql","20261217101500_clashperk_undated.sql","20261217180000_clashperk_stored_context.sql","20261217190000_clashperk_cwl_ambiguity.sql","20261218100000_clashperk_cwl_ambiguity_v2.sql",
 "20261222100000_clashperk_import_timeout.sql", // settings on two ClashPerk functions only
  "20261222120000_portable_restore_unused_plan.sql",
  "20261222180000_portable_restore_proposals.sql", // restore with plan proposals: suggestion base trigger and restore workers only
  "20261227230000_cwl_management_editor_read.sql"]); // #506 (main): SELECT on clan management for the Vize, no write path
// Bewusste Grind-Änderungen, die bereits auf main liegen (dort geprüft, hier nur übernommen).
const MAIN_GRIND_HOTFIXES=new Set(["20261222081500_grind_games_gaps.sql", // #500: Clanspiele nach Erfassungslücken (#431)
  "20261228213000_grind_owner_review_timeout.sql"]); // #508: nur Zeitlimits der Abschlussprüfung
const MAIN_HOTFIX_FILES={"grind-obsidian-view.mjs":"b3459650ff80abc75eff904d4b58d14fa9580165f67c79fbf96145c86671919c", // #502, public Grind page only
  "grind-obsidian.css":"b433062df747a49a7ed371c4a3a04c36b977aa5246513dd1782532d773440d0d", // #502, public Grind page only
  "tests/grind-public-browser.test.cjs":"018ba5f08d6693c008a8a3fdd819e923d5f87cca711529e6a42a352201cbdec9", // #502, public Grind page only
  ".github/workflows/grind-raid-evidence-uat.yml":"b78ba4f76dd4863e5b43a35e068d689170b87241b575ce5dc59409cfd638a757", // #500, CI only
  "cwl-activity-campaign-view.mjs":"642b4c8f8cb4f6a94d0486e9b450ed15b1c061c443e187e6cb3230f1cb0ab885",
  "cwl-activity-campaign.mjs":"4fe075cbbe535b878d9aab0f424f2c2f7c50988e9f934da809e2c85e5bc5ce33",
  "cwl-goldpass-view.mjs":"cf1f7831f56ab3273f445122a567b5b63ec6296eeabacc668a37c560c90955fa"}; // #506/#504 (v1.76.0), nur Versionsschlüssel ?v= der Importe
test("v1.74.0-Schutzliste vollständig und plausibel",()=>{assert.equal(fx.tag,"v1.74.0");assert.ok(fx.count>=150,"Schutzliste zu klein: "+fx.count);assert.equal(Object.keys(fx.files).length,fx.count);
 assert.ok(Object.keys(fx.files).some(f=>/cwl-grind/.test(f))&&Object.keys(fx.files).some(f=>/cwl-activity/.test(f)),"Grind/Aktivität enthalten");});
test("Geschützte Dateien (Grind, Aktivität, Collector, bestehende Migrationen) sind unverändert gegenüber LIVE v1.74.0",()=>{
 const bad=[];for(const [f,h] of Object.entries(fx.files)){const p=path.join(root,f);
  if(!fs.existsSync(p)){bad.push("fehlt: "+f);continue}
  if(crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex")!==(MAIN_HOTFIX_FILES[f]||h))bad.push("geändert: "+f)}
 assert.deepEqual(bad,[],"Weihnachts-Grind-Schutz verletzt:\n"+bad.join("\n"));});
test("Neue Migrationen nur aus der Allowlist und ohne Grind-/Aktivitäts-/Raffle-/Goldpass-Bezug",()=>{
 const known=new Set(Object.keys(fx.files).filter(f=>f.startsWith("supabase/migrations/")).map(f=>path.basename(f)));
 const now=fs.readdirSync(path.join(root,"supabase/migrations")).filter(f=>f.endsWith(".sql"));
 const added=now.filter(f=>!known.has(f)&&!MAIN_GRIND_HOTFIXES.has(f));
 assert.deepEqual(added.filter(f=>!ALLOWED_NEW_MIGRATIONS.has(f)),[],"Unbekannte neue Migration: erst Grind-/Rollover-Wirkung prüfen und bewusst in die Allowlist aufnehmen");
 for(const f of added){const t=fs.readFileSync(path.join(root,"supabase/migrations",f),"utf8");assert.doesNotMatch(t,/grind|cwl_activity|raffle|goldpass|campaign/i,f+" berührt Grind/Aktivität")}
});
