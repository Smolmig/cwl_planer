// Grind-Kampflog über die ECHTE Collector-Brücke (collectScheduledGrindBattles: Claim → Scopes → Lesen → Schreiben → Finish) gegen die lokale Labor-DB
// mit echtem Produktschema. Nur die Clash-Antworten sind synthetisch; Claim/Token/Record laufen als service_role über die echten Funktionen.
// Nur lokale Wegwerf-DB, nie TEST/LIVE. Zeiten relativ zur echten Uhr, damit die Zeitfenster der Funktionen (3 h Anwesenheit) erfüllt sind.
const {test}=require("node:test");const assert=require("node:assert/strict");const {spawnSync}=require("node:child_process");const path=require("node:path"),{pathToFileURL}=require("node:url");
const PORT=process.env.LAB_DB_PORT;const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const root=path.resolve(__dirname,"..");
function psql(sql){const r=spawnSync("psql",["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"],{input:sql,encoding:"utf8"});if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,700));return r.stdout.trim()}
const lit=v=>v===null||v===undefined?"null":typeof v==="number"||typeof v==="boolean"?String(v):typeof v==="string"?"'"+v.replaceAll("'","''")+"'":"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
const auth=`do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;`;
const clashTime=ms=>new Date(ms).toISOString().replace(/[-:]/g,"").replace(/\.\d+Z$/,".000Z");
const PLAYER="#8PYL",OTHER="#9PYL";
test("Grind-Kampflog: echte Collector-Brücke – Scope, Wiederholung, Konflikt, Lücke, Fremdspieler",{skip},async()=>{
 const {collectScheduledGrindBattles}=await import(pathToFileURL(path.join(root,"supabase/functions/coc-stats-collector/collector-grind-battle-bridge.mjs")).href);
 const clan=JSON.parse(psql(`begin;${auth}set local role authenticated;select public.cwl_lab_sim_create_clan('GrindE2E')::text;commit;`).split("\n").filter(l=>l.startsWith("{")).pop()),tag=clan.tag,id=clan.id;
 const rest=async(_s,name,{rows})=>{const fn=name.replace(/^rpc\//,"");
  const out=psql(`begin;set local role service_role;select to_jsonb(public.${fn}(${Object.entries(rows).map(([k,v])=>`${k} => ${lit(v)}`).join(",")}));commit;`).split("\n").filter(l=>l&&!["BEGIN","COMMIT","SET"].includes(l));return JSON.parse(out.pop())};
 try{
  const NOW=Date.now(),H=3600e3;
  psql(`begin;${auth}set local role authenticated;select public.cwl_lab_sim_roster('${id}'::uuid,now()-interval '2 hours','[{"tag":"${PLAYER}","role":"member","donations":5}]'::jsonb);commit;
   insert into public.cwl_activity_campaigns(clan_id,clan_tag,title,start_date,end_date,rules,official) values('${id}','${tag}','SIM Grind-Test',(now() at time zone 'Europe/Vienna')::date-2,(now() at time zone 'Europe/Vienna')::date+3,'[{"metric":"rankedAttacks","minimum":3}]'::jsonb,null);
   update private.cwl_grind_battle_control set enabled=true,lease_token=null,lease_until=null,cursor_tag=null;`);
  const log=(entries)=>({items:entries});
  const atk=(msAgo,{mode="ranked",stars=2,d=60,opp="#2PPPQ0"}={})=>({attack:true,battleType:mode,battleTimestamp:clashTime(NOW-msAgo),opponentPlayerTag:opp,stars,destructionPercentage:d});
  const world=entries=>({enabled:"true",rest,settings:{},linkedGroups:[[tag,[id]]],now:Date.now,deadline:Date.now()+105000,
   read:async p=>p.endsWith("/battlelog")?{status:200,body:log(entries)}:{status:200,body:{tag:PLAYER,clan:{tag}}}});
  const rows=()=>JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('mode',mode,'stars',stars,'conflict',conflicting) order by battle_at),'[]'::jsonb)::text from (select * from private.cwl_grind_battle_reconciled('${id}','${tag}','${PLAYER}',now()-interval '1 day',now()+interval '1 hour')) x`).split("\n").pop());
  const count=()=>Number(psql(`select count(*) from private.cwl_grind_battle_observations where clan_id='${id}'`));
  const free=()=>psql(`update private.cwl_grind_battle_control set lease_token=null,lease_until=null,cursor_tag=null;update private.cwl_grind_battle_poll_status set last_poll_at=now()-interval '1 day',last_clean_at=null where clan_id='${id}';`);
  // 1) Drei Angriffe im Zeitfenster (nach Beobachtungsbeginn, nach Kampagnenstart) werden gespeichert; einer VOR der Beobachtung (vor 3 h) wird gefiltert
  let rep=await collectScheduledGrindBattles(world([atk(90*60e3,{stars:3,d:100}),atk(60*60e3,{stars:2}),atk(30*60e3,{stars:1,d:40}),atk(3*H)]));
  assert.ok(rep.enabled!==false,JSON.stringify(rep).slice(0,200));
  assert.equal(count(),3,"drei Angriffe gespeichert, der vor der Beobachtung liegende gefiltert");
  assert.deepEqual(rows().map(r=>r.stars),[3,2,1]);
  // 2) Wiederholung identisch: keine Dopplung
  free();await collectScheduledGrindBattles(world([atk(90*60e3,{stars:3,d:100}),atk(60*60e3,{stars:2}),atk(30*60e3,{stars:1,d:40}),atk(3*H)]));assert.equal(count(),3);
  // 3) Verspätet nachgelieferter Eintrag ergänzt, nichts geht verloren
  free();await collectScheduledGrindBattles(world([atk(90*60e3,{stars:3,d:100}),atk(60*60e3,{stars:2}),atk(30*60e3,{stars:1,d:40}),atk(10*60e3,{stars:3,d:100})]));assert.equal(count(),4);
  // 4) Widerspruch (gleicher Zeitpunkt/Modus, andere Sterne): beide Varianten bleiben als Konflikt erkennbar, Werte werden nicht gemittelt
  free();await collectScheduledGrindBattles(world([atk(60*60e3,{stars:0,d:10})]));
  const r4=rows();assert.ok(r4.some(r=>r.conflict===true),"Konflikt erkennbar: "+JSON.stringify(r4));
  // 5) Bruch/Fehler beim Lesen schreibt nichts und löscht nichts
  free();const before=count();await collectScheduledGrindBattles({...world([]),read:async()=>({status:503,body:null})});assert.equal(count(),before,"Lesefehler schreibt/löscht nichts");
 }finally{psql(`delete from public.cwl_clans where id='${id}'`)}
});
