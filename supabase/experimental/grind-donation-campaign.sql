-- EXPERIMENTAL: #366 connect tested interval helper to the existing owner
-- campaign RPC. No writes to campaigns, rules, official results or evidence.
-- Keep existing tenant filter, owner checks, immutable official snapshots,
-- permissions, person-pool logic, and CW/CWL semantics unchanged.
DO $patch$
DECLARE f regprocedure:='private.cwl_activity_evidence(uuid,text,date,date)'::regprocedure;
 d text:=pg_get_functiondef(f);a text;b text;
BEGIN
 a:=$old$ select d.player_tag as tag,sum(d.positive_delta)::bigint as amount
 from public.cwl_clan_donation_observations d,bounds b
 where d.clan_id=p_clan and d.source_clash_tag=p_tag and d.observed_at>=b.lo and d.observed_at<b.hi and d.positive_delta>0
 group by d.player_tag$old$;
 b:=$new$ select d.player_tag as tag,d.amount,d.ambiguous
 from private.cwl_grind_donation_window(p_clan,p_tag,p_start,p_end) d$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity donation query changed';END IF;
 d:=replace(d,a,b);
 a:='union select tag from attacks union select tag from donations';
 b:='union select tag from attacks union select tag from donations where amount>0';
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity roster query changed';END IF;
 d:=replace(d,a,b);
 a:=$old$'donations',jsonb_build_object('value',coalesce(d.amount,0),'coverage','lower_bound')$old$;
 b:=$new$'donations',jsonb_build_object('value',coalesce(d.amount,0),'coverage','lower_bound','ambiguousIntervals',coalesce(d.ambiguous,0))$new$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'activity donation output changed';END IF;
 EXECUTE replace(d,a,b);
 IF has_function_privilege('authenticated',f,'execute') OR has_function_privilege('anon',f,'execute')
 THEN RAISE EXCEPTION 'activity evidence private rights changed';END IF;
END
$patch$;
