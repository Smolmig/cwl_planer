const {test}=require("node:test");const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");const {pathToFileURL}=require("node:url");
const PORT=process.env.LAB_DB_PORT;
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const TAG="#2PQ0LYJ",MIRROR="44444444-2222-4333-8444-555555555555",PRACTICE="55555555-2222-4333-8444-555555555555",FOREIGN="66666666-2222-4333-8444-555555555555";
const URL0="https://pstthfgrkoklqstyftnx.supabase.co",FN=URL0+"/functions/v1/coc-lab-feed";
const clash=ms=>new Date(ms).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,".000Z");
const H=3600e3;
// Erfundene Clash-Welt: ein normaler Krieg und eine Mitgliederliste.
function world(){
 const start=Date.now()-20*H,own=["#PY2","#PY8","#PY9","#PYL","#PYQ"],foe=["#8Y2","#8Y8","#8Y9","#8YL","#8YQ"];
 const side=(tag,name,tags,foes,offset,hits)=>({tag,name,clanLevel:5,badgeUrls:{},stars:hits*2,attacks:hits,destructionPercentage:60,
  members:tags.map((t,i)=>({tag:t,name:"Erfunden "+t.slice(1),townhallLevel:15,mapPosition:i+1,opponentAttacks:0,
   ...(i<hits?{attacks:[{attackerTag:t,defenderTag:foes[i],stars:2,destructionPercentage:60+i,order:offset+i+1,duration:120}]}:{})}))});
 const w={hits:2,state:"inWar",down:false,requests:[]};
 w.answer=p=>{
  w.requests.push(p);
  if(w.down)return null;
  if(p.endsWith("/members"))return{items:own.map((t,i)=>({tag:t,name:"Erfunden "+t.slice(1),role:i?"member":"leader",townHallLevel:15,expLevel:100,trophies:3000,donations:10*i,donationsReceived:0,clanRank:i+1}))};
  if(p.endsWith("/leaguegroup"))return null;
  if(p.endsWith("/currentwar"))return{state:w.state,teamSize:5,attacksPerMember:2,preparationStartTime:clash(start-24*H),startTime:clash(start),
   endTime:clash(w.state==="warEnded"?Date.now()-60e3:start+24*H),clan:side(TAG,"Praxis",own,foe,0,w.hits),opponent:side("#2PQ0LYQ","Gegner",foe,own,w.hits,1)};
  return null;
 };
 return w;
}
async function setup(t){
 const {build,entry}=require("../scripts/staging/functions/build.cjs");
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cwl-fn-"));build(dir);
 assert.throws(()=>entry("coc-lab-feed","main"),/Commit/);
 const {createStack}=require("./helpers/local-stack.cjs"),{createRest}=require("./helpers/local-rest.cjs");
 const {psql}=createStack({port:PORT}),one=async s=>JSON.parse(await psql(s)||"null");
 const users=await one("select jsonb_object_agg(split_part(email,'@',1),id) from auth.users");
 const clean=()=>psql(`set session_replication_role=replica;${["cwl_stat_attacks","cwl_stat_missed","cwl_stat_wars","cwl_clan_member_tenure","cwl_clan_donation_observations","cwl_stat_collector_status","cwl_clan_memberships","cwl_cloud_profiles"].map(x=>`delete from public.${x} where clan_id in('${MIRROR}','${PRACTICE}','${FOREIGN}');`).join("")}
  delete from private.cwl_ranked_tournament_facts where clan_id in('${MIRROR}','${PRACTICE}','${FOREIGN}');delete from private.cwl_ranked_player_status where clan_id in('${MIRROR}','${PRACTICE}','${FOREIGN}');
  delete from cwl_staging_pstthfgrkoklqstyftnx.lab_feed;delete from cwl_staging_pstthfgrkoklqstyftnx.mirrors where clan_id='${MIRROR}';delete from cwl_staging_pstthfgrkoklqstyftnx.lab_clans where clan_id in('${MIRROR}','${PRACTICE}');
  update cwl_staging_pstthfgrkoklqstyftnx.lab_feed_run set run_id=null,started_at=null,running_until=null,full_started_at=null,last_ok_at=null,last_error=null;
  delete from public.cwl_clans where id in('${MIRROR}','${PRACTICE}','${FOREIGN}');`);
 await clean();
 await psql(`insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values('${MIRROR}','Spiegelclan','${TAG}','${users.praxis}'),('${PRACTICE}','Praxisclan','${TAG}','${users.praxis}'),('${FOREIGN}','Fremder Clan','#2PQ0LYC','${users.owner}');
  insert into cwl_staging_pstthfgrkoklqstyftnx.lab_clans(clan_id,kind,label,created_by) values('${MIRROR}','mirror','LIVE-Spiegel','${users.praxis}'),('${PRACTICE}','practice','Praxis','${users.praxis}');
  insert into cwl_staging_pstthfgrkoklqstyftnx.mirrors(clan_id,source_tag,source_created_at,imported_by,digest) values('${MIRROR}','${TAG}',now()-interval '1 day','${users.praxis}','x');
  set session_replication_role=replica;
  insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,source,source_clash_tag,finalized,updated_at) values('${MIRROR}','normal:alt','normal',now()-interval '9 days',5,'api','${TAG}',true,now()-interval '8 days');`);
 const w=world(),rest=createRest({port:PORT,users}),env={SUPABASE_URL:URL0,SUPABASE_ANON_KEY:"anon",SUPABASE_SERVICE_ROLE_KEY:"service",COC_API_KEY:"spiel",CWL_STRATEGIC_AUTO_ENABLED:"false"};
 const realFetch=globalThis.fetch;
 globalThis.Deno={env:{get:n=>env[n]}};
 globalThis.fetch=async(input,init)=>{const r=new Request(input,init);
  if(r.url.startsWith(URL0+"/rest/v1/"))return rest(r);
  const m=/^https:\/\/cocproxy\.royaleapi\.dev\/v1([^?]*)/.exec(r.url);
  if(!m)throw Error("unerwartetes Ziel "+r.url);
  const b=w.answer(decodeURIComponent(m[1]));return b?Response.json(b):new Response("{}",{status:w.down?503:404})};
 t.after(async()=>{globalThis.fetch=realFetch;delete globalThis.Deno;await clean();fs.rmSync(dir,{recursive:true,force:true})});
 const {default:fn}=await import(pathToFileURL(path.join(dir,"coc-lab-feed.ts")).href);
 const call=async(headers,body={})=>{const r=await fn.fetch(new Request(FN,{method:"POST",headers:{"content-type":"application/json",...headers},body:JSON.stringify(body)}));return{http:r.status,...await r.json()}};
 const app=(user,clanId)=>call({authorization:"Bearer "+user},{clanId});
 const cron=async()=>{const s=await one("with a as(select floor(extract(epoch from clock_timestamp()))::bigint t) select jsonb_build_object('t',t,'s',encode(extensions.hmac((t::text||':cwl:collector:cron:v1')::bytea,decode((select decrypted_secret from vault.decrypted_secrets where name='cwl_collector_cron_hmac_v1'),'hex'),'sha256'),'hex')) from a");
  return call({"x-cwl-collector-cron-at":String(s.t),"x-cwl-collector-cron-signature":s.s})};
 const rpc=(user,name,args)=>rest(new Request(URL0+"/rest/v1/rpc/"+name,{method:"POST",headers:{authorization:"Bearer "+user},body:JSON.stringify(args)})).then(async r=>({status:r.status,body:await r.json()}));
 const later=min=>psql(`update cwl_staging_pstthfgrkoklqstyftnx.lab_feed_run set started_at=started_at-interval '${min} minutes',full_started_at=full_started_at-interval '${min} minutes';update public.cwl_stat_collector_status set last_checked_at=last_checked_at-interval '${min} minutes'`);
 const wars=c=>one(`select coalesce(jsonb_agg(jsonb_build_object('key',war_key,'final',finalized,'attacks',(select count(*) from public.cwl_stat_attacks a where a.clan_id=w.clan_id and a.war_key=w.war_key and a.attacker_tag like '#PY%')) order by started_at),'[]') from public.cwl_stat_wars w where clan_id='${c}'`);
 const lease=c=>one(`select to_jsonb(lease_until) from cwl_staging_pstthfgrkoklqstyftnx.lab_feed where clan_id='${c}'`);
 return{w,psql,one,app,cron,call,rpc,later,wars,lease};
}
test("DB-E2E Clash-Daten beim Benutzen: Frist, Lauf, Aus-Schalter, Zurücksetzen",{skip},async t=>{
 const s=await setup(t);
 // Niemand außer dem Testadmin mit eigenem echten Clan startet etwas.
 for(const [u,c] of [["owner",MIRROR],["labci",MIRROR],["praxis",FOREIGN],["niemand",MIRROR]])assert.equal((await s.app(u,c)).http,403,u);
 assert.equal((await s.call({})).http,400);
 assert.equal((await s.call({"x-cwl-collector-cron-at":String(Math.floor(Date.now()/1000)),"x-cwl-collector-cron-signature":"0".repeat(64)})).http,401);
 assert.equal(await s.lease(MIRROR),null);
 // Zeitplan ohne Benutzung: kein Abruf.
 assert.equal((await s.cron()).ran,false);
 assert.equal(s.w.requests.length,0);
 // Benutzung: laufender Krieg kommt über den regulären Weg an, gespiegelter Verlauf bleibt.
 const first=await s.app("praxis",MIRROR);
 assert.equal(first.ok,true,JSON.stringify(first));assert.equal(first.ran,true);assert.equal(first.summary.wars,1);assert.equal(first.summary.members,1);
 let wars=await s.wars(MIRROR);assert.equal(wars.length,2);assert.deepEqual([wars[1].final,wars[1].attacks],[false,2]);
 assert.deepEqual(await s.wars(PRACTICE),[]);assert.deepEqual(await s.wars(FOREIGN),[]);
 // Sofort erneut: kein zweiter Abruf.
 const n=s.w.requests.length;assert.equal((await s.app("praxis",MIRROR)).ran,false);assert.equal(s.w.requests.length,n);
 // Zeitplan nach 30 Minuten: neuer Stand, Frist unverändert.
 const until=await s.lease(MIRROR);
 Object.assign(s.w,{hits:4,state:"warEnded"});await s.later(30);
 const auto=await s.cron();assert.equal(auto.ran,true,JSON.stringify(auto));assert.equal(auto.ok,true);
 wars=await s.wars(MIRROR);assert.deepEqual([wars[1].final,wars[1].attacks],[true,4]);
 assert.equal(await s.lease(MIRROR),until,"Zeitplan verlängert nie");
 // Clash nicht erreichbar: ehrlich als Fehler, vorhandene Daten bleiben.
 s.w.down=true;await s.later(30);const down=await s.cron();assert.equal(down.ok,false);
 const st=(await s.rpc("praxis","cwl_lab_feed_status",{p_clan:MIRROR})).body;assert.ok(st.lastError);assert.ok(st.lastOkAt);assert.ok(st.mirroredFrom);
 assert.deepEqual(await s.wars(MIRROR),wars);s.w.down=false;
 // Frist abgelaufen: Zeitplan steht still.
 await s.psql(`update cwl_staging_pstthfgrkoklqstyftnx.lab_feed set lease_until=now()-interval '1 minute'`);await s.later(30);
 let m=s.w.requests.length;assert.equal((await s.cron()).ran,false);assert.equal(s.w.requests.length,m);
 // Ausgeschaltet bleibt aus, auch bei Benutzung.
 assert.equal((await s.rpc("praxis","cwl_lab_feed_switch",{p_clan:MIRROR,p_on:false})).body.paused,true);
 assert.equal((await s.app("praxis",MIRROR)).ran,false);assert.equal(await s.lease(MIRROR),null);assert.equal(s.w.requests.length,m);
 // Je Clash-Tag nur ein Clan: der zuletzt benutzte.
 await s.rpc("praxis","cwl_lab_feed_switch",{p_clan:MIRROR,p_on:true});assert.ok(await s.lease(MIRROR));
 await s.rpc("praxis","cwl_lab_feed_touch",{p_clan:PRACTICE});assert.equal(await s.lease(MIRROR),null);assert.ok(await s.lease(PRACTICE));
 // Ranked nimmt nur Spieler von Clans mit laufender Frist, auch wenn der abgelöste Clan eben noch gesehen wurde.
 const claim=()=>s.one(`update private.cwl_ranked_collector_control set enabled=true,lease=null,lease_until='-infinity',paused_until='-infinity';
  select coalesce(jsonb_agg(x->>'clanId'),'[]') from jsonb_array_elements(public.cwl_ranked_claim(12)->'targets') x`);
 await s.psql(`delete from private.cwl_ranked_player_status where clan_id in('${MIRROR}','${PRACTICE}')`);
 assert.deepEqual(await claim(),[],"abgelöster Clan wird nicht weiter abgefragt");
 await s.rpc("praxis","cwl_lab_feed_touch",{p_clan:MIRROR});
 const claimed=await claim();assert.ok(claimed.length>=5&&claimed.every(c=>c===MIRROR),JSON.stringify(claimed));
 // Kopierter Turnierstand, von TEST aufgefrischt (#PY2), neben einem selbst gesammelten (#PY8).
 const fact=(tag,first)=>`('${MIRROR}','${TAG}','${tag}','1','',1,now(),${first},'{}')`;
 await s.psql(`insert into private.cwl_ranked_tournament_facts(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number,observed_at,first_observed_at,summary)
  values${fact("#PY2","now()-interval '9 days'")},${fact("#PY8","now()")}`);
 const ranked=t=>s.one(`select coalesce(jsonb_agg(player_tag order by player_tag),'[]') from private.${t} where clan_id='${MIRROR}'`);
 // Zurücksetzen: Selbstgesammeltes weg, Gespiegeltes bleibt, danach aus.
 assert.notEqual((await s.rpc("praxis","cwl_lab_feed_reset",{p_clan:MIRROR,p_confirm_name:"falsch"})).status,200);
 const reset=await s.rpc("praxis","cwl_lab_feed_reset",{p_clan:MIRROR,p_confirm_name:"Spiegelclan"});assert.equal(reset.status,200,JSON.stringify(reset.body));assert.equal(reset.body.paused,true);
 assert.deepEqual((await s.wars(MIRROR)).map(x=>x.key),["normal:alt"]);
 assert.deepEqual(await ranked("cwl_ranked_tournament_facts"),["#PY2"],"kopierter Turnierstand bleibt, selbst gesammelter geht");
 assert.deepEqual(await ranked("cwl_ranked_player_status"),["#PY2"]);
 assert.notEqual((await s.rpc("owner","cwl_lab_feed_begin",{})).status,200,"Lauf nur für den Dienst");
});
