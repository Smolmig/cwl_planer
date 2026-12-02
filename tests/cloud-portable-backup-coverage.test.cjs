"use strict";
// Read-only production catalog inventory verified 2026-11-29. This is not a
// restore implementation or authorization source. Keep it aligned with future schema changes.
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const inventory={
 businessPending:["cwl_activity_account_links","cwl_activity_campaigns","cwl_activity_member_marks","cwl_goldpass_raffles"],
 derived:["cwl_strategic_assignments","cwl_strategic_recompute_claims","cwl_stat_collector_status","cwl_clan_presence"],
 access:["cwl_access_blocks","cwl_clan_invites","cwl_clan_memberships"],
 internal:["cwl_portable_plan_recovery_candidates","cwl_portable_restore_checkpoints"],
 envelope:["cwl_clans"]
};
const included=[
 "cwl_change_events","cwl_clan_absence_observations","cwl_clan_cw_missed_decisions",
 "cwl_clan_donation_observations","cwl_clan_management_rules","cwl_clan_member_tenure",
 "cwl_clan_review_decisions","cwl_cloud_profiles","cwl_group_archives",
 "cwl_missed_owner_decisions","cwl_own_lineup_archives","cwl_plan_review_state",
 "cwl_plan_suggestions","cwl_profile_snapshots","cwl_stat_attacks","cwl_stat_missed","cwl_stat_wars"
];
test("Verified production inventory separates missing persistent feature data from access and recomputable state",async()=>{
 const {PORTABLE_CLOUD_TABLES,PORTABLE_CLOUD_BACKUP_FORMAT}=await import("../cloud-portable-backup-core.mjs");
 const actual=PORTABLE_CLOUD_TABLES.map(x=>x.name).sort();
 assert.equal(PORTABLE_CLOUD_BACKUP_FORMAT,1);
 assert.deepEqual(actual,[...included].sort());
 const all=[...included,...Object.values(inventory).flat()];
 assert.equal(all.length,31);assert.equal(new Set(all).size,31);
 for(const name of inventory.businessPending)assert.ok(!actual.includes(name),name);
});
test("Until a witnessed format upgrade, all four omitted feature datasets are disclosed",async()=>{
 const {portableBackupText}=await import("../cloud-portable-backup-ui.mjs");
 const html=fs.readFileSync(path.resolve(__dirname,"../cloud-app.html"),"utf8");
 for(const word of ["Goldpass","Grind","Discord","Mehrfachaccounts","CW-Berichte"]){
  assert.match(portableBackupText("de").disclaimer,new RegExp(word));
  assert.match(html.match(/id="cloudPortableDisclaimer"[^>]*>([^<]*)/)[1],new RegExp(word));
 }
 for(const word of ["Goldpass","Grind","Discord","account links","normal clan war reports"])assert.match(portableBackupText("en").disclaimer,new RegExp(word));
});

test("Occupied replacement target gets an actionable localized error without mislabeling other failures",async()=>{
 const {portableRestoreErrorText}=await import("../cloud-portable-backup-ui.mjs");
 const error=new Error("Cloud-Backup: Replacement clan already contains raffle, member metadata or strategic planning data");
 assert.match(portableRestoreErrorText(error,"de"),/wirklich neuen, leeren Clan/);
 assert.match(portableRestoreErrorText(error,"en"),/genuinely new, empty clan/);
 assert.equal(portableRestoreErrorText(new Error("Original server receipt not found"),"de"),"Original server receipt not found");
});
