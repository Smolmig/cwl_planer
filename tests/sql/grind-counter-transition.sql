-- Synthetic PG17 test only. No production schema or player data.
DO $test$
DECLARE r record; total bigint:=0; t timestamptz:='2026-11-15 00:00:00+01'; n integer;
BEGIN
 -- 4500 already earned before the campaign: first observation = baseline.
 SELECT * INTO r FROM private.cwl_grind_counter_transition(NULL,NULL,NULL,NULL,t,t,true,4500);
 IF r.amount<>0 OR r.reason<>'baseline' THEN RAISE EXCEPTION 'Precampaign donations credited'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,4500,t+interval '30 min',t+interval '30 min',true,5300);
 IF r.amount<>800 THEN RAISE EXCEPTION 'Normal delta incorrect'; END IF;
 total:=total+private.cwl_grind_counter_window_amount(r.amount,r.interval_from,r.interval_to,'2026-11-15','2026-12-15');
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t+interval '30 min',t+interval '30 min',true,5300,t+interval '1 hour',t+interval '1 hour',false,NULL);
 IF r.amount<>0 OR r.reason<>'absent' THEN RAISE EXCEPTION 'Absent counter credited'; END IF;
 -- If the first post-return poll already sees 400, credit it ONLY with verified reset semantics.
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t+interval '1 hour',t+interval '1 hour',false,NULL,t+interval '90 min',t+interval '90 min',true,400,'verified_rejoin',t+interval '1 hour');
 IF r.amount<>400 OR r.reason<>'verified_rejoin' THEN RAISE EXCEPTION 'Proved rejoin delta lost'; END IF;
 total:=total+private.cwl_grind_counter_window_amount(r.amount,r.interval_from,r.interval_to,'2026-11-15','2026-12-15');
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t+interval '90 min',t+interval '90 min',true,400,t+interval '2 hours',t+interval '2 hours',true,1800,'verified_season',t+interval '100 min');
 IF r.amount<>1800 OR r.reason<>'verified_season' THEN RAISE EXCEPTION 'Proved season delta lost'; END IF;
 total:=total+private.cwl_grind_counter_window_amount(r.amount,r.interval_from,r.interval_to,'2026-11-15','2026-12-15');
 IF total<>3000 THEN RAISE EXCEPTION 'Reset sequence lost campaign progress: %',total; END IF;
 -- Unknown falling counter: rebaseline, then count only subsequent positive change.
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,5300,t+interval '30 min',t+interval '30 min',true,100);
 IF r.amount<>0 OR r.reason<>'unverified_reset_or_correction' THEN RAISE EXCEPTION 'Unverified reset invented donations'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t+interval '30 min',t+interval '30 min',true,100,t+interval '60 min',t+interval '60 min',true,500);
 IF r.amount<>400 THEN RAISE EXCEPTION 'Positive delta after reset lost'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,5300,t+interval '30 min',t+interval '30 min',true,0);
 IF r.amount<>0 THEN RAISE EXCEPTION 'Zero reset subtracted progress'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,0,t+interval '30 min',t+interval '30 min',true,400);
 IF r.amount<>400 THEN RAISE EXCEPTION 'Confirmed zero baseline lost'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,false,NULL,t+interval '30 min',t+interval '30 min',true,400);
 IF r.amount<>0 OR r.reason<>'return_unverified' THEN RAISE EXCEPTION 'Unverified return credited'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,100,t+interval '4 hours',t+interval '4 hours',true,900);
 IF r.amount<>0 OR r.reason<>'observation_gap' THEN RAISE EXCEPTION 'Gap credited'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,100,t+interval '30 min',t+interval '30 min',true,NULL);
 IF r.amount<>0 OR r.reason<>'missing_counter' THEN RAISE EXCEPTION 'Missing counter treated as zero'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,NULL,t+interval '30 min',t+interval '30 min',true,900);
 IF r.amount<>0 OR r.reason<>'baseline_after_missing' THEN RAISE EXCEPTION 'Missing baseline credited'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,100,t,t,true,100);
 IF r.amount<>0 OR r.reason<>'stale_or_overlapping' THEN RAISE EXCEPTION 'Replay credited'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t+interval '10 sec',true,100,t+interval '5 sec',t+interval '15 sec',true,900);
 IF r.amount<>0 OR r.reason<>'stale_or_overlapping' THEN RAISE EXCEPTION 'Overlapping requests credited'; END IF;
 SELECT * INTO r FROM private.cwl_grind_counter_transition(t,t,true,100,t+interval '30 min',t+interval '30 min',true,100);
 IF r.amount<>0 OR r.reason<>'unchanged' THEN RAISE EXCEPTION 'Unchanged counter credited'; END IF;
 BEGIN
  PERFORM private.cwl_grind_counter_transition(t,t,true,100,t+interval '30 min',t+interval '30 min',true,500,'verified_rejoin',t);
  RAISE EXCEPTION 'Rejoin proof accepted without absence';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.cwl_grind_counter_transition(t,t,true,100,t+interval '30 min',t+interval '30 min',true,500,'verified_season',t-interval '1 sec');
  RAISE EXCEPTION 'Old reset proof accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM private.cwl_grind_counter_transition(t,t,true,100,t+interval '30 min',t+interval '30 min',true,-1);
  RAISE EXCEPTION 'Negative counter accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Boundary overlap cannot silently count pre-start or post-end donations.
 IF private.cwl_grind_counter_window_amount(800,t-interval '1 min',t+interval '1 min','2026-11-15','2026-11-15')<>0
 OR private.cwl_grind_counter_window_amount(800,t,t+interval '1 day','2026-11-15','2026-11-15')<>0
 OR private.cwl_grind_counter_window_amount(800,t,t+interval '23 hours','2026-11-15','2026-11-15')<>800
 OR private.cwl_grind_counter_window_amount(800,t,t+interval '23 hours','2026-11-16','2026-11-16')<>0
 THEN RAISE EXCEPTION 'Campaign boundary incorrect'; END IF;
 -- Vienna daylight-saving dates: 23-hour spring day, 25-hour fall day.
 IF private.cwl_grind_counter_window_amount(1,'2026-03-29 00:00+01','2026-03-29 23:59+02','2026-03-29','2026-03-29')<>1
 OR private.cwl_grind_counter_window_amount(1,'2026-03-29 00:00+01','2026-03-30 00:00+02','2026-03-29','2026-03-29')<>0
 OR private.cwl_grind_counter_window_amount(1,'2026-10-25 00:00+02','2026-10-25 23:59+01','2026-10-25','2026-10-25')<>1
 THEN RAISE EXCEPTION 'DST boundary incorrect'; END IF;
 IF has_function_privilege('authenticated','private.cwl_grind_counter_transition(timestamptz,timestamptz,boolean,integer,timestamptz,timestamptz,boolean,integer,text,timestamptz)','EXECUTE')
 OR has_function_privilege('anon','private.cwl_grind_counter_window_amount(bigint,timestamptz,timestamptz,date,date)','EXECUTE')
 OR has_function_privilege('service_role','private.cwl_grind_counter_transition(timestamptz,timestamptz,boolean,integer,timestamptz,timestamptz,boolean,integer,text,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'Unapproved access to counter helpers'; END IF;
 RAISE NOTICE 'PASS: 3000 donations over rejoin and season resets; unknown resets, gaps, replay, DST and permissions';
END;
$test$;
