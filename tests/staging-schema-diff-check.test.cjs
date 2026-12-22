const {test}=require("node:test");const assert=require("node:assert/strict");const {check}=require("../scripts/staging/localdb/schema-diff-check.cjs");
test("Schema-Diff-Prüfung: #492-Objekte erlaubt, Grind/Aktivität/Collector verboten",()=>{
 assert.deepEqual(check("> fn|private.cwl_cp_store(c uuid)|abc\n> col|private.cwl_clashperk_evidence.data\n< fn|public.cwl_export_owned_backup(p_clan_ids uuid[])|1\n> fn|public.cwl_export_owned_backup(p_clan_ids uuid[])|2\n"),[]);
 assert.equal(check("> fn|public.cwl_grind_battle_finish(p_token uuid)|1").length,1);
 assert.equal(check("< col|public.cwl_activity_campaigns.rules|x").length,1);
 assert.equal(check("> fn|public.cwl_unbekannt()|1").length,1,"unbekannte Änderung wird nicht stillschweigend akzeptiert");
});
test("Schema-Diff-Prüfung: #500 nur mit exakt festgehaltenem Stand, Restore-Funktionen namentlich",()=>{
 const counter="> fn|private.cwl_record_grind_games_counter(p_clan uuid, p_tag text, p_player text, p_at timestamp with time zone, p_value bigint)|";
 assert.deepEqual(check(counter+"d9e35f92293f3e7b6999567de1436964"),[]);
 assert.equal(check(counter+"0000").length,1,"jede weitere Änderung an der Grind-Funktion fällt auf");
 assert.deepEqual(check("> fn|public.cwl_restore_witnessed_multi_clans(p uuid)|1\n> fn|public.cwl_verify_owned_backup_witness(p uuid)|1"),[]);
});
