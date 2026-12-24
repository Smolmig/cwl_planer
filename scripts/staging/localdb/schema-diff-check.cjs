"use strict";
// Prüft die Ausgabe von schema-diff.sh. Erlaubt sind:
//  - #492-Objekte (ClashPerk), neu gegenüber LIVE, nach Namen;
//  - die bewusst geänderten Backup-/Restore-Funktionen (#46, Migrationen 20261222120000 und 20261222180000) und der auf main liegende
//    Clanspiele-Hotfix #500, jeweils nur mit exakt festgehaltenem Fingerabdruck (alt und neu).
// Alles andere, insbesondere Grind, Aktivität, Goldpass, Raffle, Kampagne und Collector, macht die Prüfung rot.
// Nach einer beabsichtigten Änderung: schema-diff.sh ausführen und die betroffenen Zeilen hier ersetzen.
const fs=require("node:fs");
const ALLOW=[/clashperk/i,/\bcwl_cp_[a-z_]+\(/];
const PINNED=new Set([
 // #46 Wiederherstellung
 "fn|private.cwl_restore_witnessed_multi_member_worker(p_receipt_id uuid, p_payload jsonb, p_source_index integer, p_target_clan_ids uuid[], p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|02957a536d7ac96d8b8a0f95b5c6161f",
 "fn|private.cwl_restore_witnessed_pristine_clan_worker(p_receipt_id uuid, p_payload jsonb, p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|f3c9c2774fabfd1b23b739d414317815",
 "fn|private.cwl_restore_witnessed_multi_member_worker(p_receipt_id uuid, p_payload jsonb, p_source_index integer, p_target_clan_ids uuid[], p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|9d8af87dd11a9be57408c115ad586f49",
 "fn|private.cwl_restore_witnessed_pristine_clan_worker(p_receipt_id uuid, p_payload jsonb, p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|d0007a9baf803ebefbcac2d9b2d99f66",
 "fn|public.cwl_export_owned_backup(p_clan_ids uuid[])|40cc1ea44bbca931486596f10532d21d",
 "fn|public.cwl_export_owned_backup(p_clan_ids uuid[])|11af65479cddda23a55b8510e555cdd4",
 "fn|public.cwl_has_owned_backup_witness(p_receipt_id uuid, p_payload jsonb)|b323c816dd04bf81e33d6d7f8b2ed81f",
 "fn|public.cwl_issue_owned_backup_witness(p_clan_ids uuid[])|be9f702ab493f2625f286bbed50fd0cd",
 "fn|public.cwl_issue_owned_backup_witness(p_clan_ids uuid[])|74f8de07c1e1fe7b8cd4802316dce0c9",
 "fn|public.cwl_restore_witnessed_multi_clans(p_receipt_id uuid, p_payload jsonb, p_target_clan_ids uuid[], p_expected_revisions bigint[], p_expected_target_fingerprints text[], p_apply boolean, p_confirmation text)|5399fa5ce072f4581f59483fccd6da45",
 "fn|public.cwl_restore_witnessed_pristine_clan(p_receipt_id uuid, p_payload jsonb, p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|f7fce6158981d7f40be9ae3a5054cb9e",
 "fn|public.cwl_restore_witnessed_multi_clans(p_receipt_id uuid, p_payload jsonb, p_target_clan_ids uuid[], p_expected_revisions bigint[], p_expected_target_fingerprints text[], p_apply boolean, p_confirmation text)|4c72e5491ab44f1ac099db252d44e839",
 "fn|public.cwl_restore_witnessed_pristine_clan(p_receipt_id uuid, p_payload jsonb, p_target_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|1117537bcf6a044dd701a838147cc599",
 "fn|public.cwl_verify_owned_backup_witness(p_receipt_id uuid, p_payload jsonb, p_target_clan_ids uuid[])|aef0366b2ad763a106b0f712f4e588b4",
 "fn|public.cwl_verify_owned_backup_witness(p_receipt_id uuid, p_payload jsonb, p_target_clan_ids uuid[])|9034bb67de281042cf4969ae6cb522cc",
 // #496 Wiederherstellung mit Planvorschlägen (Migration 20261222180000)
 "fn|private.cwl_capture_suggestion_base()|d3dcc83edce1960910537d17b3a0caee",
 "fn|private.cwl_capture_suggestion_base()|65955b9d37c6dedb5204022a07b492f6",
 "fn|private.cwl_restore_witnessed_missing_history_worker(p_receipt_id uuid, p_payload jsonb, p_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|8079a16a9f06b519e9743ec74f62f874",
 "fn|private.cwl_restore_witnessed_missing_history_worker(p_receipt_id uuid, p_payload jsonb, p_clan_id uuid, p_expected_revision bigint, p_expected_target_fingerprint text, p_apply boolean, p_confirmation text)|86c3b278e4d22b2480b9773aa02b90e7",
 // #500 (Migration 20261222081500)
 "con|private.cwl_grind_games_deltas.cwl_grind_games_deltas_check|465b076a5417869e63883896eb3651f4",
 "con|private.cwl_grind_games_deltas.cwl_grind_games_deltas_check|ebbb7f3ffe190c9306a791810cacdbea",
 "fn|private.cwl_grind_exception_metrics(p_campaign uuid, p_hi timestamp with time zone)|f65901fcb39f335d10ca9ba85af75e7e",
 "fn|private.cwl_grind_exception_metrics(p_campaign uuid, p_hi timestamp with time zone)|04ec75b51248978527ffb16f86fa2826",
 "fn|private.cwl_record_grind_games_counter(p_clan uuid, p_tag text, p_player text, p_at timestamp with time zone, p_value bigint)|e745efc6136188b33763953890eaf116",
 "fn|private.cwl_record_grind_games_counter(p_clan uuid, p_tag text, p_player text, p_at timestamp with time zone, p_value bigint)|d9e35f92293f3e7b6999567de1436964",
]);
const FORBID=/grind|activity|goldpass|raffle|campaign|collector|rollover/i;
function check(text){
 const bad=[];
 for(const l of text.split("\n")){if(!/^[<>] /.test(l)||PINNED.has(l.slice(2)))continue;const key=l.slice(2).split("|").slice(0,2).join("|");
  if(FORBID.test(key)||!ALLOW.some(r=>r.test(key)))bad.push(l.slice(0,160));}
 return bad;
}
module.exports={check,PINNED};
if(require.main===module){const bad=check(fs.readFileSync(process.argv[2],"utf8"));
 if(bad.length){console.error("Unerwartete Schema-Unterschiede gegenüber LIVE:\n"+bad.join("\n"));process.exit(1)}console.log("Schema-Unterschiede nur in der Allowlist.");}
