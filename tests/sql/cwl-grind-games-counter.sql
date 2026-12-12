BEGIN;
INSERT INTO auth.users(id,email) VALUES('f4220000-0000-4000-8000-000000000001','games-fixture@example.invalid');
INSERT INTO public.cwl_clans(id,name,clash_tag,owner_user_id) VALUES
 ('f4220000-0000-4000-8000-000000000002','Games fixture','#2PYL','f4220000-0000-4000-8000-000000000001'),
 ('f4220000-0000-4000-8000-000000000003','Other fixture','#8PYL','f4220000-0000-4000-8000-000000000001');
INSERT INTO public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules)
SELECT 'f4220000-0000-4000-8000-000000000002','#2PYL','donations only',(now() AT TIME ZONE 'Europe/Vienna')::date-1,(now() AT TIME ZONE 'Europe/Vienna')::date+1,'[{"metric":"donations","minimum":1}]';
SET LOCAL ROLE service_role;
DO $test$
DECLARE c uuid:='f4220000-0000-4000-8000-000000000002';other uuid:='f4220000-0000-4000-8000-000000000003';p text:='#G9QL';
 t timestamptz:=date_trunc('second',clock_timestamp())-interval '2 hours'; d date:=(now() AT TIME ZONE 'Europe/Vienna')::date;r jsonb;
BEGIN
 INSERT INTO public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present)
 VALUES(c,'#2PYL',p,t,t,t,t,true),(other,'#8PYL',p,t,t,t,t,true);
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t,50000);
 IF r->>'status'<>'baseline' OR r->>'delta'<>'0' THEN RAISE EXCEPTION 'first counter credited';END IF;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '10 minutes',51000);
 IF r->>'delta'<>'1000' THEN RAISE EXCEPTION 'positive increase missing';END IF;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '10 minutes',51000);
 IF private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '10 minutes',52000)->>'status' IS DISTINCT FROM 'conflict' THEN RAISE EXCEPTION 'conflicting counter';END IF;
 IF r->>'status'<>'duplicate_or_old' THEN RAISE EXCEPTION 'duplicate';END IF;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '20 minutes',100);
 IF r->>'status'<>'reset' THEN RAISE EXCEPTION 'reset';END IF;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '30 minutes',300);
 IF r->>'delta'<>'200' THEN RAISE EXCEPTION 'post reset';END IF;
 UPDATE public.cwl_clan_member_tenure SET is_present=false,last_observed_at=t+interval '40 minutes',state_changed_at=t+interval '40 minutes' WHERE clan_id=c;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '45 minutes',1000);
 IF r->>'status'<>'no_scope' THEN RAISE EXCEPTION 'absent player';END IF;
 UPDATE public.cwl_clan_member_tenure SET is_present=true,last_observed_at=t+interval '50 minutes',last_present_at=t+interval '50 minutes',state_changed_at=t+interval '50 minutes',observed_visits=2 WHERE clan_id=c;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '55 minutes',1500);
 IF r->>'status'<>'new_visit' OR r->>'delta'<>'0' THEN RAISE EXCEPTION 'foreign visit credited';END IF;
 r:=private.cwl_record_grind_games_counter(c,'#2PYL',p,t+interval '60 minutes',1750);
 IF r->>'delta'<>'250' THEN RAISE EXCEPTION 'post return';END IF;
 r:=private.cwl_record_grind_games_counter(other,'#8PYL',p,t+interval '60 minutes',1750);
 IF r->>'status'<>'no_scope' THEN RAISE EXCEPTION 'foreign scope';END IF;
 r:=private.cwl_grind_games_progress(c,'#2PYL',p,d-1,d+1);
 IF r#>>'{evidence,clanGamesPoints,value}'<>'1450' THEN RAISE EXCEPTION 'progress mismatch %',r;END IF;
 IF private.cwl_grind_games_progress(c,'#2PYL',p,d+2,d+3)->'evidence'<>'{}'::jsonb THEN RAISE EXCEPTION 'window leak';END IF;
 IF (SELECT count(*) FROM private.cwl_grind_games_baseline WHERE clan_id=c)<>1 OR (SELECT count(*) FROM private.cwl_grind_games_deltas WHERE clan_id=c)<>3 THEN RAISE EXCEPTION 'storage growth';END IF;
 IF has_table_privilege('anon','private.cwl_grind_games_baseline','SELECT') OR has_table_privilege('authenticated','private.cwl_grind_games_deltas','SELECT') OR has_table_privilege('service_role','private.cwl_grind_games_deltas','UPDATE') OR has_function_privilege('authenticated','private.cwl_record_grind_games_counter(uuid,text,text,timestamptz,bigint)','execute') THEN RAISE EXCEPTION 'ACL';END IF;
END
$test$;
RESET ROLE;
ROLLBACK;
