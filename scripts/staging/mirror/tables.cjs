"use strict";
// Register des LIVE-Spiegels (#494): EINE Quelle für den Lese-Export (live-export.sql) und den TEST-Import (lab-mirror.sql).
// Reihenfolge = Einfügereihenfolge (Eltern vor Kindern). `actors` = Personenbezüge (werden nie exportiert, in TEST auf den
// Testadmin gesetzt), `drop` = Spalten, die TEST selbst vergibt, `newerThanLive` = in der veröffentlichten Version noch nicht vorhanden.
const byClan="t.clan_id=$CLAN", byCampaign="t.campaign_id in (select id from public.cwl_activity_campaigns where clan_id=$CLAN)";
const T=(name,extra={})=>({name,where:byClan,actors:[],drop:["clan_id"],...extra});
const own=(name,extra={})=>T(name,{where:byCampaign,drop:[],...extra});
// Sammelprotokolle: Der Export nimmt nur mit, was TEST auswerten kann (`exportFrom` ersetzt dort "Tabelle + where").
// Der Import bleibt unverändert. Wie viele Zeilen es in LIVE sind, steht je Tabelle in `sourceRows` der Datei.
// Anwesenheitspunkte: Die Wertung sucht nur den nächsten Punkt vor und nach einem Angriff (cwl_grind_battle_membership_at).
// Behalten werden deshalb erster und letzter Punkt je Stunde sowie jeder Wechsel von Anwesenheit/Aufenthalt. Weggelassene
// Punkte liegen immer zwischen zwei gleichen, höchstens eine Stunde entfernten: jede Einordnung bleibt gleich.
const ROSTER_STATE="p.is_present,p.visit_number,floor(extract(epoch from p.observed_at)/3600)";
const rosterPoints=`(select p.*,(${["lag","lead"].flatMap(f=>ROSTER_STATE.split(/,(?=p\.|floor)/).map(x=>`${f}(${x}) over o is distinct from ${x}`)).join(" or ")}) keep
  from private.cwl_grind_battle_roster_points p where p.clan_id=$CLAN
  window o as (partition by p.source_clash_tag,p.player_tag order by p.observed_at,p.is_present,p.visit_number)) t where t.keep`;
// Spendenstände und Abrufprotokolle liest nur die Prüfung „Datenabdeckung“ (cwl_grind_coverage_review). Sie ist erst nach
// Ende eines noch nicht abgeschlossenen Events verfügbar; nur dessen Zeitraum wird mitgenommen.
const reviewable=(table,at)=>`private.${table} t where t.clan_id=$CLAN and exists(select 1 from public.cwl_activity_campaigns a where a.clan_id=t.clan_id
  and a.clan_tag=t.source_clash_tag and a.official is null and a.empty_closure is null and a.start_at is not null and a.end_at<=now()
  and t.${at}>=a.start_at-interval '1 hour' and t.${at}<a.end_at+interval '4 hours')`;
module.exports=[
 T("public.cwl_cloud_profiles",{actors:["updated_by"]}),
 T("public.cwl_clan_member_tenure"),
 T("public.cwl_clan_absence_observations"),
 T("public.cwl_clan_donation_observations"),
 T("public.cwl_clan_review_decisions"),
 T("public.cwl_stat_wars"),
 T("public.cwl_stat_attacks"),
 T("public.cwl_stat_missed"),
 T("public.cwl_stat_collector_status"),
 T("private.cwl_clashperk_evidence",{newerThanLive:true}),
 T("private.cwl_ranked_tournament_facts"),
 T("private.cwl_ranked_player_status"),
 T("public.cwl_group_archives"),
 T("public.cwl_own_lineup_archives"),
 T("public.cwl_profile_snapshots",{drop:["clan_id","id"]}),
 T("public.cwl_plan_review_state",{actors:["locked_by"]}),
 T("public.cwl_plan_suggestions",{actors:["author_id","decided_by"]}),
 T("public.cwl_strategic_assignments"),
 T("public.cwl_strategic_manual_requests",{actors:["actor_id"]}),
 T("public.cwl_change_events",{actors:["actor_id"],drop:["clan_id","id"]}),
 T("public.cwl_clan_management_rules"),
 T("public.cwl_clan_cw_missed_decisions",{actors:["actor_id"],drop:["clan_id","id"]}),
 T("public.cwl_missed_owner_decisions",{actors:["actor_id"],drop:["clan_id","id"]}),
 T("public.cwl_activity_campaigns"),
 T("public.cwl_activity_account_links"),
 T("public.cwl_activity_member_marks"),
 T("public.cwl_goldpass_raffles",{actors:["updated_by"]}),
 own("private.cwl_grind_player_exceptions"),
 own("private.cwl_grind_exception_facts"),
 own("private.cwl_grind_rule_changes",{actors:["actor"]}),
 own("private.cwl_grind_publications",{drop:["public_id"]}),
 own("private.cwl_grind_confirmed_reviews",{actors:["reviewed_by"]}),
 T("private.cwl_grind_raid_observations"),
 T("private.cwl_grind_battle_poll_observations",{exportFrom:reviewable("cwl_grind_battle_poll_observations","observed_at")}),
 T("private.cwl_grind_battle_response_coverage",{exportFrom:reviewable("cwl_grind_battle_response_coverage","observed_at")}),
 T("private.cwl_grind_battle_observations"),
 T("private.cwl_grind_battle_poll_status"),
 T("private.cwl_grind_battle_roster_points",{exportFrom:rosterPoints,helpers:["keep"]}),
 T("private.cwl_grind_games_baseline"),
 T("private.cwl_grind_games_deltas"),
 T("private.cwl_grind_donation_samples",{exportFrom:reviewable("cwl_grind_donation_samples","read_started")}),
];
