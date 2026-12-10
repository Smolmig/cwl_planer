-- Disposable synthetic backup roundtrip seed. Never execute in hosted DB.
INSERT INTO auth.users(id,email) VALUES('f3530000-0000-4000-8000-000000000011','raid-backup@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES('f3530000-0000-4000-8000-000000000012','Raid backup fixture','#2PYL','f3530000-0000-4000-8000-000000000011');
SET ROLE service_role;
SELECT public.cwl_record_grind_raid_evidence('f3530000-0000-4000-8000-000000000012','#2PYL','[
 {"clanTag":"#2PYL","start":"2026-03-06T07:00:00.000Z","end":"2026-03-09T07:00:00.000Z","totalAttacks":6,"members":[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":12000}]},
 {"clanTag":"#2PYL","start":"2026-03-06T07:00:00.000Z","end":"2026-03-09T07:00:00.000Z","totalAttacks":6,"members":[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":13000}]},
 {"clanTag":"#2PYL","start":"2026-03-13T07:00:00.000Z","end":"2026-03-16T07:00:00.000Z","totalAttacks":6,"members":[{"tag":"#G9QL","attacks":6,"limit":6,"baseLimit":5,"bonusLimit":1,"capitalGold":14000}]}
]');
RESET ROLE;
