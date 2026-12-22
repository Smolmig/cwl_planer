"use strict";
// Prüft die Ausgabe von schema-diff.sh: erlaubt sind nur #492-Objekte (ClashPerk) und die drei bewusst geänderten Backup-/Restore-Funktionen.
// Alles andere (insbesondere Grind, Aktivität, Goldpass, Raffle, Kampagne, Collector) macht die Prüfung rot.
const fs=require("node:fs");
const ALLOW=[/clashperk/i,/\bcwl_cp_[a-z_]+\(/,/cwl_restore_witnessed_multi_member_worker/,/cwl_restore_witnessed_pristine_clan_worker/,/public\.cwl_export_owned_backup\(/];
const FORBID=/grind|activity|goldpass|raffle|campaign|collector|rollover/i;
function check(text){
 const bad=[];
 for(const l of text.split("\n")){if(!/^[<>] /.test(l))continue;const key=l.slice(2).split("|").slice(0,2).join("|");
  if(FORBID.test(key)||!ALLOW.some(r=>r.test(key)))bad.push(l.slice(0,160));}
 return bad;
}
module.exports={check};
if(require.main===module){const bad=check(fs.readFileSync(process.argv[2],"utf8"));
 if(bad.length){console.error("Unerwartete Schema-Unterschiede gegenüber LIVE:\n"+bad.join("\n"));process.exit(1)}console.log("Schema-Unterschiede nur in der Allowlist (#492).");}
