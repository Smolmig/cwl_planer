-- READ-ONLY reconciliation for the TEST project (pstthfgrkoklqstyftnx) SQL editor. Counts only, no tags/names.
-- Compare with scripts/clashperk/original-inventory.py (numbers taken straight from the files) and the import preview.
select cl.name as clan,
  count(*) filter (where w.war_type='normal') as regular_wars,
  count(*) filter (where w.war_type='cwl') as cwl_wars,
  (select count(*) from public.cwl_stat_attacks a where a.clan_id=cl.id and a.war_key like 'cp:%') as own_attacks,
  (select count(*) from public.cwl_stat_missed m where m.clan_id=cl.id and m.war_key like 'cp:%') as missed_records,
  (select coalesce(sum(m.missed_count),0) from public.cwl_stat_missed m where m.clan_id=cl.id and m.war_key like 'cp:%') as missed_sum,
  (select jsonb_object_agg(kind,n) from (select kind,count(*) n from private.cwl_clashperk_evidence e where e.clan_id=cl.id group by kind) k) as evidence_by_kind,
  (select count(*) from public.cwl_stat_wars x where x.clan_id=cl.id and x.source='api') as untouched_api_wars
from public.cwl_clans cl left join public.cwl_stat_wars w on w.clan_id=cl.id and w.war_key like 'cp:%'
group by cl.id,cl.name order by cl.name;
