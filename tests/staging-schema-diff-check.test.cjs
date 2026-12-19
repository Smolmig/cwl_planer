const {test}=require("node:test");const assert=require("node:assert/strict");const {check}=require("../scripts/staging/localdb/schema-diff-check.cjs");
test("Schema-Diff-Prüfung: #492-Objekte erlaubt, Grind/Aktivität/Collector verboten",()=>{
 assert.deepEqual(check("> fn|private.cwl_cp_store(c uuid)|abc\n> col|private.cwl_clashperk_evidence.data\n< fn|public.cwl_export_owned_backup(p_clan_ids uuid[])|1\n> fn|public.cwl_export_owned_backup(p_clan_ids uuid[])|2\n"),[]);
 assert.equal(check("> fn|public.cwl_grind_battle_finish(p_token uuid)|1").length,1);
 assert.equal(check("< col|public.cwl_activity_campaigns.rules|x").length,1);
 assert.equal(check("> fn|public.cwl_unbekannt()|1").length,1,"unbekannte Änderung wird nicht stillschweigend akzeptiert");
});
