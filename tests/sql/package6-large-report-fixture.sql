-- Synthetic maximal 50v50 normal war with 200 documented attacks.
-- Shared by archive and backup load fixtures; NEVER use on hosted DB.
CREATE FUNCTION public.fixture_large_normal_report(p_start timestamptz,p_tag text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $fn$
WITH players AS (
 SELECT side,i,'#'||CASE WHEN side=0 THEN 'P' ELSE 'Q' END||
  substr('0289PYLQGR',((i-1)/10)+1,1)||substr('0289PYLQGR',((i-1)%10)+1,1) AS tag
 FROM generate_series(0,1) side CROSS JOIN generate_series(1,50) i
), members AS (
 SELECT p.side,p.i,jsonb_build_object('tag',p.tag,'name','Fixture '||p.i,
  'mapPosition',p.i,'townHallLevel',19,'missed',0,'attacks',
  (SELECT jsonb_agg(jsonb_build_object('attackerTag',p.tag,'defenderTag',d.tag,
   'stars',3,'destructionPercentage',100,'order',p.side*100+(p.i-1)*2+n) ORDER BY n)
   FROM generate_series(1,2) n JOIN players d ON d.side=1-p.side AND d.i=p.i)) AS member
 FROM players p
), sides AS (
 SELECT side,jsonb_build_object('tag',CASE WHEN side=0 THEN p_tag ELSE '#PYQ' END,
  'name',CASE WHEN side=0 THEN 'Fixture own' ELSE 'Fixture enemy' END,
  'stars',150,'destructionPercentage',100,'attacks',100,'members',jsonb_agg(member ORDER BY i)) AS body
 FROM members GROUP BY side
)
SELECT jsonb_build_object('format_version',1,'source_clash_tag',p_tag,
 'war_key','normal:'||to_char(p_start AT TIME ZONE 'UTC','YYYYMMDD"T"HH24MISS')||'.000Z:#PYQ',
 'started_at',p_start,'ended_at',p_start+interval '1 day',
 'startTime',to_char(p_start AT TIME ZONE 'UTC','YYYYMMDD"T"HH24MISS')||'.000Z',
 'endTime',to_char((p_start+interval '1 day') AT TIME ZONE 'UTC','YYYYMMDD"T"HH24MISS')||'.000Z',
 'state','warEnded','source','api','complete',true,'teamSize',50,'attacksPerMember',2,'result','draw',
 'clan',(SELECT body FROM sides WHERE side=0),'opponent',(SELECT body FROM sides WHERE side=1))
$fn$;
