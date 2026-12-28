"use strict";
// Erzeugt TEST-Migrationsdateien aus bereits geprüften Produkt-Migrationen (supabase/migrations) bzw. TEST-lokalem SQL,
// ohne die Quelle zu verändern: eigene Transaktionssteuerung (begin/commit) wird entfernt, weil der Runner ALLES in EINER
// Transaktion ausführt (Dry-Run = Rollback). Ein Staging-Marker-Check wird vorangestellt. Aufruf ohne Argumente schreibt, mit --check prüft.
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"../../..");
const MARK=`do $m$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null then
  raise exception 'Nicht das isolierte Test-Projekt (Staging-Marker fehlt)' using errcode='42501'; end if;
end $m$;
`;
const EDITOR_READ_PRE=`do $p$ declare r record; begin
 for r in select * from (values
  ('cwl_clan_member_tenure','cwl_tenure_manager_read','cwl_tenure_owner_read'),
  ('cwl_clan_management_rules','cwl_management_rules_manager_read','cwl_management_rules_owner_read'),
  ('cwl_clan_donation_observations','cwl_clan_donation_observations_manager_read','cwl_clan_donation_observations_owner_read'),
  ('cwl_clan_absence_observations','cwl_clan_absence_observations_manager_read','cwl_clan_absence_observations_owner_read'),
  ('cwl_clan_review_decisions','cwl_review_manager_select','cwl_review_owner_select'),
  ('cwl_clan_cw_missed_decisions','cwl_clan_cw_missed_manager_read','cwl_clan_cw_missed_owner_read')) v(tbl,neu,alt) loop
  if exists(select 1 from pg_policies where schemaname='public' and tablename=r.tbl and policyname=r.neu)
  then execute format('alter policy %I on public.%I rename to %I',r.neu,r.tbl,r.alt); end if;
 end loop;
end $p$;
`;
const JOBS=[
 {out:"0003_clashperk_cwl_ambiguity_v2.sql",src:"supabase/migrations/20261218100000_clashperk_cwl_ambiguity_v2.sql",
  head:"-- TEST-Migration 0003: Produkt-Migration 20261218100000_clashperk_cwl_ambiguity_v2.sql (#492), aus der Quelle erzeugt\n-- (scripts/staging/migrate/product-migration.cjs). Idempotent (create or replace). 20261217190000 bleibt unverändert.\n",strip:true},
 {out:"0011_clashperk_import_timeout.sql",src:"supabase/migrations/20261222100000_clashperk_import_timeout.sql",
  head:"-- TEST-Migration 0011: Produkt-Migration 20261222100000_clashperk_import_timeout.sql, aus der Quelle erzeugt\n-- (scripts/staging/migrate/product-migration.cjs). Nur Funktionseinstellungen (Importzeitlimit), idempotent.\n",strip:true},
 {out:"0012_portable_restore_unused_plan.sql",src:"supabase/migrations/20261222120000_portable_restore_unused_plan.sql",
  head:"-- TEST-Migration 0012: Produkt-Migration 20261222120000_portable_restore_unused_plan.sql, aus der Quelle erzeugt\n-- (scripts/staging/migrate/product-migration.cjs). Nur Prüfbedingungen und Zeitlimits der Wiederherstellung, idempotent.\n",strip:true},
 {out:"0013_live_mirror.sql",src:"scripts/staging/lab/lab-mirror.sql",
  head:"-- TEST-Migration 0013: TEST-lokaler LIVE-Spiegel (#494), aus scripts/staging/lab/lab-mirror.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0014_grind_games_gaps.sql",src:"supabase/migrations/20261222081500_grind_games_gaps.sql",
  head:"-- TEST-Migration 0014: Produkt-Migration 20261222081500_grind_games_gaps.sql (#500, #431), aus der Quelle erzeugt\n-- (scripts/staging/migrate/product-migration.cjs). Nur Clanspiele-Differenzen nach Erfassungslücken.\n",strip:true},
 {out:"0015_portable_restore_proposals.sql",src:"supabase/migrations/20261222180000_portable_restore_proposals.sql",
  head:"-- TEST-Migration 0015: Produkt-Migration 20261222180000_portable_restore_proposals.sql, aus der Quelle erzeugt\n-- (scripts/staging/migrate/product-migration.cjs). Nur Ausgangsstand von Planvorschlägen bei der Wiederherstellung, idempotent.\n",strip:true},
 {out:"0016_live_mirror_proposals.sql",src:"scripts/staging/lab/lab-mirror-proposals.sql",
  head:"-- TEST-Migration 0016: LIVE-Spiegel mit Planvorschlägen, aus scripts/staging/lab/lab-mirror-proposals.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0017_live_mirror_chunks.sql",src:"scripts/staging/lab/lab-mirror-chunks.sql",
  head:"-- TEST-Migration 0017: LIVE-Spiegel in kleinen Paketen laden, aus scripts/staging/lab/lab-mirror-chunks.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0018_collector_cron_hmac.sql",src:"supabase/migrations/20261110160000_cwl_collector_cron_hmac.sql",
  head:"-- TEST-Migration 0018: Produkt-Migration 20261110160000_cwl_collector_cron_hmac.sql, aus der Quelle erzeugt. Eigener Schlüssel im TEST-Vault, idempotent.\n",strip:false},
 {out:"0019_lab_feed.sql",src:"scripts/staging/lab/lab-feed.sql",
  head:"-- TEST-Migration 0019: Clash-Daten beim Benutzen, befristet, aus scripts/staging/lab/lab-feed.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0020_lab_feed_schedule.sql",src:"scripts/staging/lab/lab-feed-schedule.sql",
  head:"-- TEST-Migration 0020: befristeter Zeitplan, aus scripts/staging/lab/lab-feed-schedule.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0021_lab_feed_begin.sql",src:"scripts/staging/lab/lab-feed-begin.sql",
  head:"-- TEST-Migration 0021: Start des Clash-Abrufs korrigiert, aus scripts/staging/lab/lab-feed-begin.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0022_lab_feed_ranked.sql",src:"scripts/staging/lab/lab-feed-ranked.sql",
  head:"-- TEST-Migration 0022: Ranked beim befristeten Clash-Abruf (Zurücksetzen, Clanliste), aus scripts/staging/lab/lab-feed-ranked.sql erzeugt. Idempotent.\n",strip:false},
 {out:"0023_management_editor_read.sql",src:"supabase/migrations/20261227230000_cwl_management_editor_read.sql",
  head:"-- TEST-Migration 0023: Produkt-Migration 20261227230000_cwl_management_editor_read.sql (#506, #183), aus der Quelle erzeugt. Nur Lesezugriff des Vizes.\n-- Die Quelle benennt sechs Policies um; der Vorspann nimmt eine schon erfolgte Umbenennung zurück, damit die Datei wiederholbar bleibt.\n",
  pre:EDITOR_READ_PRE,strip:false},
 {out:"0024_grind_owner_review_timeout.sql",src:"supabase/migrations/20261228213000_grind_owner_review_timeout.sql",
  head:"-- TEST-Migration 0024: Produkt-Migration 20261228213000_grind_owner_review_timeout.sql (#508), aus der Quelle erzeugt. Nur Zeitlimits, idempotent.\n",strip:true},
 {out:"0004_import_baseline.sql",src:"scripts/staging-uat/baseline.sql",
  head:"-- TEST-Migration 0004: TEST-lokale Basislinie für die Import-UAT (#492), aus scripts/staging-uat/baseline.sql erzeugt. Idempotent.\n",strip:false}];
function build(j){
 let t=fs.readFileSync(path.join(root,j.src),"utf8").replace(/\r\n/g,"\n");
 if(j.strip){
  const lines=t.split("\n");
  const bi=lines.findIndex(l=>/^\s*begin\s*;\s*$/i.test(l)),ci=lines.map((l,i)=>/^\s*commit\s*;\s*$/i.test(l)?i:-1).filter(i=>i>=0).pop();
  if(bi<0||ci==null||ci<0)throw new Error("begin;/commit; nicht gefunden in "+j.src);
  lines.splice(ci,1);lines.splice(bi,1);t=lines.join("\n");
 }
 if(/^\s*(begin|commit|rollback|start\s+transaction)\s*;/im.test(t))throw new Error("Transaktionssteuerung verbleibt in "+j.out);
 return j.head+MARK+(j.pre||"")+t;
}
const dst=path.join(root,"scripts/staging/migrations");let bad=0;
for(const j of JOBS){
 const want=build(j),f=path.join(dst,j.out);
 if(process.argv.includes("--check")){ if(!fs.existsSync(f)||fs.readFileSync(f,"utf8")!==want){console.error("veraltet: "+j.out);bad++;} }
 else fs.writeFileSync(f,want);
}
if(bad)process.exit(1);
