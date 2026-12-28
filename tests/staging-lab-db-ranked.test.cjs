// Ranked über den ECHTEN produktiven Collector (supabase/functions/coc-ranked-collector/collect.mjs) gegen die lokale Labor-DB (echtes Produktschema).
// Nur die Clash-Antworten sind synthetisch (read), Claim/Record/Release laufen als service_role über die echten Funktionen. Nur lokale Wegwerf-DB, nie TEST/LIVE.
const {test}=require("node:test");const assert=require("node:assert/strict");const {spawnSync}=require("node:child_process");const path=require("node:path"),{pathToFileURL}=require("node:url");
const PORT=process.env.LAB_DB_PORT;const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const root=path.resolve(__dirname,"..");
function psql(sql){const r=spawnSync("psql",["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"],{input:sql,encoding:"utf8"});if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,700));return r.stdout.trim()}
const lit=v=>v===null||v===undefined?"null":typeof v==="number"||typeof v==="boolean"?String(v):typeof v==="string"?"'"+v.replaceAll("'","''")+"'":"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
const rpc=async(name,args)=>{const out=psql(`begin;set local role service_role;select to_jsonb(public.${name}(${Object.entries(args).map(([k,v])=>`${k} => ${lit(v)}`).join(",")}));commit;`).split("\n").filter(l=>l&&l!=="BEGIN"&&l!=="COMMIT"&&l!=="SET");return JSON.parse(out.pop())};
const auth=`do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;`;
const PLAYER="#8PYL",GROUP="#Q9QL",SEASON="1796619600";
const fight=(t,s)=>({trophies:t,stars:s,destructionPercentage:s===3?100:80});
const ATK=[15,28,26,26,28,40,32,40,30,40,15,40,40,31,40,28,21,24,29,40,21,32,40,23],DEF=[13,9,18,11,11,12,14,0,13,20,12,9,0,12,21,13,17,13,15,0,16,14];
const logs=(n=ATK.length,m=DEF.length)=>({attackLogs:ATK.slice(0,n).map((t,i)=>fight(t,t===40?3:2)),defenseLogs:DEF.slice(0,m).map(t=>fight(t,t===0?3:2))});
function world(clanTag,{profileClan=clanTag,group=GROUP,season=SEASON,n,m}={}){
 const calls=[];
 const read=async p=>{calls.push(p);
  if(p==="/players/"+encodeURIComponent(PLAYER))return{status:200,body:{tag:PLAYER,clan:{tag:profileClan},name:"Synthetisch",townHallLevel:18,currentLeagueGroupTag:group,currentLeagueSeasonId:Number(season),previousLeagueGroupTag:"",previousLeagueSeasonId:0,leagueTier:{id:105000034,name:"Legend League III"}}};
  if(p.startsWith("/leaguegroup/"))return{status:200,body:{members:[{playerTag:PLAYER,clanTag,attackWinCount:24,attackLoseCount:0,defenseWinCount:19,defenseLoseCount:3,leagueTrophies:1014}],...logs(n,m)}};
  if(p.endsWith("/leaguehistory"))return{status:200,body:{items:[]}};
  if(p.endsWith("/battlelog"))return{status:200,body:[]};
  return{status:404,body:null}};
 return {read,calls};
}
test("Ranked: echter Collector gegen die lokale DB – Wochenwechsel, Wiederholung, Teildaten, Scope-Ablehnung, Sichtbarkeit",{skip},async()=>{
 const {collectRanked}=await import(pathToFileURL(path.join(root,"supabase/functions/coc-ranked-collector/collect.mjs")).href);
 const sim=psql(`begin;${auth}set local role authenticated;select public.cwl_lab_sim_create_clan('RankedE2E')::text;commit;`).split("\n").filter(l=>l.startsWith("{")).pop();
 const clan=JSON.parse(sim),tag=clan.tag,id=clan.id;
 try{
  psql(`begin;${auth}set local role authenticated;select public.cwl_lab_sim_roster('${id}'::uuid,now()-interval '1 minute','[{"tag":"${PLAYER}","role":"member","donations":5}]'::jsonb);commit;
   update private.cwl_ranked_collector_control set enabled=true,lease=null,lease_until='-infinity',paused_until='-infinity';
   insert into cwl_staging_pstthfgrkoklqstyftnx.lab_feed(clan_id,user_id,lease_until) select id,owner_user_id,now()+interval '1 hour' from public.cwl_clans where id='${id}';`); // TEST fragt nur Clans mit laufender Frist ab
  const fresh=()=>psql(`update private.cwl_ranked_player_status set last_attempt_at=now()-interval '2 days' where clan_id='${id}';update private.cwl_ranked_collector_control set lease=null,lease_until='-infinity';`);
  const facts=()=>JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('season',season_id,'group',group_tag,'a',jsonb_array_length(attack_rows),'d',jsonb_array_length(defense_rows),'total',summary->'totalTrophies') order by season_id),'[]'::jsonb)::text from private.cwl_ranked_tournament_facts where clan_id='${id}'`));
  const run=async w=>collectRanked({rpc,read:w.read,limit:12});
  // Woche 1 vollständig: 24 Angriffe, 22 Verteidigungen werden gespeichert
  let rep=await run(world(tag));
  assert.equal(rep.checked,1);assert.equal(rep.successful,1);assert.equal(rep.failures,0);
  let f=facts();assert.equal(f.length,1);assert.equal(f[0].season,SEASON);assert.equal(f[0].a,24);assert.equal(f[0].d,22);
  // Sofortige Wiederholung: Claim sperrt (40-Minuten-Fenster) – nichts wird doppelt gespeichert
  rep=await run(world(tag));assert.equal(rep.checked,0,"Claim vergibt den Spieler innerhalb des Wartefensters nicht erneut");assert.equal(facts().length,1);
  // Wiederholung nach Ablauf des Fensters mit identischen Daten: keine Dopplung, gleiche Zeilen
  fresh();rep=await run(world(tag));assert.equal(rep.successful,1);f=facts();assert.equal(f.length,1);assert.equal(f[0].a,24);assert.equal(f[0].d,22);
  // Teildaten (nur 10 Angriffe/5 Verteidigungen geliefert): bereits gespeicherte Zeilen gehen nie verloren
  fresh();rep=await run(world(tag,{n:10,m:5}));f=facts();assert.equal(f.length,1);assert.ok(f[0].a>=24&&f[0].d>=22,"Teilantwort darf Gespeichertes nicht verkleinern: "+JSON.stringify(f));
  // Wochenwechsel: neue Gruppe/Saison erzeugt eine zweite Faktenzeile, die alte bleibt
  fresh();rep=await run(world(tag,{group:"#J9QL",season:"1797224400"}));f=facts();assert.equal(f.length,2);assert.deepEqual(f.map(x=>x.season),[SEASON,"1797224400"]);
  // Scope-Ablehnung: Spieler gehört laut API nicht (mehr) zum Simulationsclan -> nichts gespeichert, Fehler gezählt
  const before=JSON.stringify(facts());fresh();rep=await run(world(tag,{profileClan:"#2PP8"}));assert.equal(rep.successful,0);assert.equal(rep.failures,1);assert.equal(JSON.stringify(facts()),before);
  // Normale Statistik-Anzeige: der Eigentümer sieht die Auswertung über die reguläre Funktion, ein Fremder nicht
  const ov=JSON.parse(psql(`begin;${auth}set local role authenticated;select public.cwl_ranked_overview('${id}'::uuid,null)::text;commit;`).split("\n").filter(l=>l.startsWith("{")||l.startsWith("[")).pop());
  assert.ok(JSON.stringify(ov).includes(PLAYER),"Eigentümer sieht den Spieler in der Ranked-Übersicht");
  const foreign=psql(`begin;do $$ declare l uuid; begin select id into strict l from auth.users where email='owner@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;set local role authenticated;select coalesce(public.cwl_ranked_overview('${id}'::uuid,null)::text,'null');commit;`).split("\n").pop();
  assert.ok(!foreign.includes(PLAYER),"Fremder Clan-Eigentümer sieht nichts: "+foreign.slice(0,120));
 }finally{psql(`delete from public.cwl_clans where id='${id}'`)}
});
