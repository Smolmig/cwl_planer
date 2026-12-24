const {test}=require("node:test");const assert=require("node:assert/strict");const {check,PINNED}=require("../scripts/staging/localdb/schema-diff-check.cjs");
test("Schema-Diff-Prüfung: #492-Objekte erlaubt, Grind/Aktivität/Collector verboten",()=>{
 assert.deepEqual(check("> fn|private.cwl_cp_store(c uuid)|abc\n> col|private.cwl_clashperk_evidence.data\n"),[]);
 assert.equal(check("> fn|public.cwl_grind_battle_finish(p_token uuid)|1").length,1);
 assert.equal(check("< col|public.cwl_activity_campaigns.rules|x").length,1);
 assert.equal(check("> fn|public.cwl_unbekannt()|1").length,1,"unbekannte Änderung wird nicht stillschweigend akzeptiert");
});
test("Schema-Diff-Prüfung: Restore-Funktionen und #500 nur mit exakt festgehaltenem Stand",()=>{
 assert.deepEqual(check([...PINNED].map(l=>"> "+l).join("\n")),[]);
 for(const name of ["public.cwl_export_owned_backup","public.cwl_restore_witnessed_multi_clans","private.cwl_record_grind_games_counter"]){
  const line=[...PINNED].find(l=>l.startsWith("fn|"+name+"("));assert.ok(line,name);
  assert.equal(check("> "+line.replace(/[0-9a-f]{4}$/,"zzzz")).length,1,"jede weitere Änderung fällt auf: "+name);
 }
});
