"use strict";
// Prüft die Ausgabe von schema-diff.sh: erlaubt sind nur #492-Objekte (ClashPerk), die bewusst geänderten Backup-/Restore-Funktionen
// (#46, Migration 20261222120000) und der auf main liegende Clanspiele-Hotfix #500 mit exakt festgehaltenem Stand.
// Alles andere (insbesondere Grind, Aktivität, Goldpass, Raffle, Kampagne, Collector) macht die Prüfung rot.
const fs=require("node:fs");
const ALLOW=[/clashperk/i,/\bcwl_cp_[a-z_]+\(/,/cwl_restore_witnessed_multi_member_worker/,/cwl_restore_witnessed_pristine_clan_worker/,/public\.cwl_export_owned_backup\(/,
 /public\.cwl_(issue|verify)_owned_backup_witness\(/,/public\.cwl_restore_witnessed_(multi_clans|pristine_clan)\(/];
// #500 (Migration 20261222081500): nur diese drei Objekte, alt und neu jeweils mit diesem Fingerabdruck.
const HOTFIX=new Set(["con|private.cwl_grind_games_deltas.cwl_grind_games_deltas_check|465b076a5417869e63883896eb3651f4",
 "con|private.cwl_grind_games_deltas.cwl_grind_games_deltas_check|ebbb7f3ffe190c9306a791810cacdbea",
 "fn|private.cwl_grind_exception_metrics(p_campaign uuid, p_hi timestamp with time zone)|f65901fcb39f335d10ca9ba85af75e7e",
 "fn|private.cwl_grind_exception_metrics(p_campaign uuid, p_hi timestamp with time zone)|04ec75b51248978527ffb16f86fa2826",
 "fn|private.cwl_record_grind_games_counter(p_clan uuid, p_tag text, p_player text, p_at timestamp with time zone, p_value bigint)|e745efc6136188b33763953890eaf116",
 "fn|private.cwl_record_grind_games_counter(p_clan uuid, p_tag text, p_player text, p_at timestamp with time zone, p_value bigint)|d9e35f92293f3e7b6999567de1436964"]);
const FORBID=/grind|activity|goldpass|raffle|campaign|collector|rollover/i;
function check(text){
 const bad=[];
 for(const l of text.split("\n")){if(!/^[<>] /.test(l)||HOTFIX.has(l.slice(2)))continue;const key=l.slice(2).split("|").slice(0,2).join("|");
  if(FORBID.test(key)||!ALLOW.some(r=>r.test(key)))bad.push(l.slice(0,160));}
 return bad;
}
module.exports={check};
if(require.main===module){const bad=check(fs.readFileSync(process.argv[2],"utf8"));
 if(bad.length){console.error("Unerwartete Schema-Unterschiede gegenüber LIVE:\n"+bad.join("\n"));process.exit(1)}console.log("Schema-Unterschiede nur in der Allowlist.");}
