begin;
do $test$
declare
 rules jsonb:='{"minimumType":"triples","minimum":3,"base":0,"one":0,"two":0,"three":3,"perStar":0,"requireDiscord":false,"perAttack":1,"highBonus":0,"perfectBonus":0,"excludeMissed":true}';
 e jsonb:='{"complete":false,"warCount":7,"players":[{"tag":"#G9QL","name":"A","appearances":5,"attacks":4,"stars":12,"one":0,"two":0,"three":4,"missed":1},{"tag":"#J9QL","name":"B","appearances":5,"attacks":4,"stars":10,"one":0,"two":2,"three":2,"missed":0,"unknown":1},{"tag":"#P9QL","name":"C","appearances":7,"attacks":7,"stars":18,"one":0,"two":3,"three":4,"missed":0}]}';
 p jsonb;
begin
 perform private.cwl_goldpass_validate(rules,'{"#G9QL":{"missedException":true}}');
 p:=private.cwl_goldpass_preview(e,rules,'{}');
 if p->>'total'<>'19' or p#>>'{rows,0,reason}'<>'missed_attack' or p#>>'{rows,1,reason}'<>'minimum_not_met' then raise exception 'default eligibility mismatch %',p;end if;
 p:=private.cwl_goldpass_preview(e,rules,'{"#G9QL":{"missedException":true},"#J9QL":{"missedException":true}}');
 if p->>'total'<>'35' or p#>>'{rows,0,tickets}'<>'16' or p#>>'{rows,1,tickets}'<>'0' then raise exception 'exception waived other requirements %',p;end if;
 p:=private.cwl_goldpass_preview(e,rules||'{"requireDiscord":true}', '{"#G9QL":{"missedException":true}}');
 if p->>'total'<>'0' then raise exception 'Discord bypass';end if;
 p:=private.cwl_goldpass_preview(e,rules-'excludeMissed','{}');
 if p->>'total'<>'35' then raise exception 'legacy rules changed';end if;
 begin
  perform private.cwl_goldpass_validate(rules||'{"excludeMissed":"true"}','{}');
  raise exception 'invalid flag accepted';
 exception when invalid_parameter_value then null;end;
 begin
  perform private.cwl_goldpass_validate(rules,'{"#G9QL":{"missedException":"true"}}');
  raise exception 'invalid exception accepted';
 exception when invalid_parameter_value then null;end;
end;
$test$;
rollback;
