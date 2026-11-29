"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const owner="00000000-0000-4000-8000-000000000099",clanId="00000000-0000-4000-8000-000000000001",campaignId="00000000-0000-4000-8000-000000000011";
const created="2026-11-29T00:00:00Z";
async function fixture(){
 const core=await import("../cloud-portable-backup-core.mjs");
 const tables=Object.fromEntries(core.PORTABLE_CLOUD_TABLES_V2.map(s=>[s.name,[]]));
 const add=(name,data)=>{const spec=core.PORTABLE_CLOUD_TABLES_V2.find(s=>s.name===name);tables[name].push({...Object.fromEntries(spec.columns.map(k=>[k,null])),clan_id:clanId,...data});};
 add("cwl_cloud_profiles",{data_version:9,revision:1,profile_json:{members:[],locks:[],archives:[]}});
 add("cwl_goldpass_raffles",{season:"2026-11",clan_tag:"#PYP",official:{winner:{tag:"#PYY"}}});
 add("cwl_activity_campaigns",{id:campaignId,clan_tag:"#PYP",official:{winner:{tag:"#PYQ"}}});
 add("cwl_activity_member_marks",{clan_tag:"#PYP",player_tag:"#PYY",discord:false});
 add("cwl_activity_account_links",{clan_tag:"#PYP",player_tag:"#PYQ",primary_tag:"#PYY"});
 add("cwl_normal_war_details",{source_clash_tag:"#PYG",war_key:"normal:fixture",started_at:created,ended_at:"2026-11-30T00:00:00Z",captured_at:"2026-11-30T00:01:00Z",report:{source_clash_tag:"#PYG",war_key:"normal:fixture",complete:true}});
 return {core,snapshot:{kind:"cwl-cloud-app-backup",format_version:2,created_at:created,consistency:"server-stable-statement",clans:[{source_clan_id:clanId,name:" Fixture ",clash_tag:"#PYP",tables}]},serverReceipt:{id:"00000000-0000-4000-8000-000000000098",owner_user_id:owner,payload_sha256:"a".repeat(64),snapshot_at:created}};
}
test("Format 2 validates all 22 datasets, retains explicit false and official results without activating v1 restore",async()=>{
 const {core,snapshot,serverReceipt}=await fixture();
 const file=await core.createPortableCloudBackupV2({snapshot,serverReceipt});
 const checked=await core.verifyPortableCloudBackupV2(JSON.parse(JSON.stringify(file)));
 assert.equal(core.PORTABLE_CLOUD_BACKUP_FORMAT,1);
 assert.equal(core.PORTABLE_CLOUD_TABLES.length,17);
 assert.equal(core.PORTABLE_CLOUD_TABLES_V2.length,22);
 assert.equal(checked.clans[0].name," Fixture ");
 assert.equal(core.canonicalBackupJson(checked.clans[0].tables.cwl_normal_war_details),core.canonicalBackupJson(snapshot.clans[0].tables.cwl_normal_war_details));
 assert.equal(checked.clans[0].tables.cwl_activity_member_marks[0].discord,false);
 assert.equal(checked.clans[0].tables.cwl_goldpass_raffles[0].official.winner.tag,"#PYY");
 assert.equal(checked.clans[0].tables.cwl_activity_campaigns[0].official.winner.tag,"#PYQ");
 await assert.rejects(core.verifyPortableCloudBackup(file),/Version nicht unterstützt/);
 const tampered=JSON.parse(JSON.stringify(file));tampered.clans[0].tables.cwl_activity_campaigns[0].official.winner.tag="#PYP";
 await assert.rejects(core.verifyPortableCloudBackupV2(tampered),/Integritätsprüfung/);
});
test("Format 2 rejects missing dataset, extra column, duplicate campaign, unsafe number and missing witness",async()=>{
 const {core,snapshot,serverReceipt}=await fixture();
 const create=fn=>{const copy=structuredClone(snapshot);fn(copy.clans[0].tables,copy);return core.createPortableCloudBackupV2({snapshot:copy,serverReceipt});};
 await assert.rejects(create(t=>delete t.cwl_activity_member_marks),/Datensatz fehlt/);
 await assert.rejects(create(t=>delete t.cwl_normal_war_details),/Datensatz fehlt/);
 await assert.rejects(create(t=>t.cwl_normal_war_details.push({...t.cwl_normal_war_details[0]})),/doppelter Primärschlüssel/);
 await assert.rejects(create(t=>t.cwl_activity_account_links[0].secret="never"),/unerlaubtes Feld/);
 await assert.rejects(create(t=>t.cwl_activity_campaigns.push({...t.cwl_activity_campaigns[0]})),/doppelter Primärschlüssel/);
 await assert.rejects(create(t=>t.cwl_goldpass_raffles[0].revision=Number.MAX_SAFE_INTEGER+1),/nicht verlustfrei/);
 await assert.rejects(create(t=>t.cwl_activity_campaigns[0].official=[]),/ungültiges offizielles/);
 await assert.rejects(core.createPortableCloudBackupV2({snapshot,serverReceipt:null}),/Server-Beleg/);
});
