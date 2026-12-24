const {test}=require("node:test");const assert=require("node:assert/strict");
const path=require("node:path"),{pathToFileURL}=require("node:url");const {spawnSync}=require("node:child_process");
const PORT=process.env.LAB_DB_PORT;
// Läuft nur mit lokaler Labor-DB (run-lab-tests.sh setzt LAB_DB_PORT). Ohne sie: ausdrücklich übersprungen, nie "bestanden".
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const root=path.resolve(__dirname,"..");
const lit=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
function psql(sql){const r=spawnSync("psql",["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"],{input:sql,encoding:"utf8"});
 if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,800));return r.stdout.trim().split("\n")}
const as=email=>`do $$ declare l uuid; begin select id into strict l from auth.users where email='${email}'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;`;
const RULES={minimumType:"none",minimum:0,base:1,one:0,two:0,three:2,perStar:0,requireDiscord:false};
const SEASON="2026-12";

test("DB-E2E Goldpass: komplette CWL im Simulationsclan → Gruppe/Aufstellung → echte Goldpass-Funktion, Sollwerte unabhängig aus Rohdaten und JS-Kern",{skip},async()=>{
 const sim=await import(pathToFileURL(path.join(root,"scripts/staging/lab/sim/cwl-lab-sim.mjs")).href);
 const core=await import(pathToFileURL(path.join(root,"cwl-goldpass-core.mjs")).href);
 const tag=psql(`begin;${as("labci@cwl.example.invalid")}set local role authenticated;select public.cwl_lab_sim_create_clan('Probe')->>'tag';rollback;`).pop();
 assert.match(tag,/^#2PP[0289PYLQGRJCUV]$/);
 const s=sim.createSim("cwl-complete",{own:tag}),steps=[];for(let r;(r=s.step());)steps.push(r);
 assert.equal(steps.length,8);assert.ok(steps.every(r=>r.archive&&r.snapshot),"jeder Schritt hat Krieg + Archiv");
 const write=r=>[`insert into res select public.cwl_lab_sim_record((select (v->>'id')::uuid from sc),${lit(r.snapshot.war)},${lit(r.snapshot.attacks)},${lit(r.snapshot.missed)});`,
  `insert into res select (public.cwl_lab_sim_cwl_archive((select (v->>'id')::uuid from sc),${lit(r.archive.season)}::jsonb#>>'{}',${r.archive.day},${lit(r.archive.group)},${lit(r.archive.lineup)}))::text;`].join("\n");
 const cid="(select (v->>'id')::uuid from sc)";
 const man=(a,rev,extra="")=>`public.cwl_goldpass_manage(${cid},'${SEASON}','${a}'${rev===null?"":","+rev}${extra})`;
 const attempt=(key,call)=>`do $$ declare m text; begin begin perform ${call}; m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('${key}',to_jsonb(m)); end $$;`;
 const out=psql(["begin;","create temp table res(r text);","create temp table out(k text,v jsonb);","grant all on res,out to authenticated;",as("labci@cwl.example.invalid"),"set local role authenticated;",
  "create temp table sc as select public.cwl_lab_sim_create_clan('Gold') v;",
  ...steps.slice(0,6).map(write),
  `insert into out select 'read6',${man("read",null)};`,
  `insert into out select 'save',${man("save",0,","+lit(RULES)+",'{}'::jsonb,true")};`,
  attempt("draw6",man("draw",1,",p_expected_witness=>(select v->>'witness' from out where k='save')")),
  ...steps.slice(6).map(write),
  `insert into out select 'read8',${man("read",null)};`,
  attempt("wrongWitness",man("draw",1,",p_expected_witness=>'falsch'")),
  `insert into out select 'draw',${man("draw",1,",p_expected_witness=>(select v->>'witness' from out where k='read8')")};`,
  `insert into out select 'redraw',${man("draw",1,",p_expected_witness=>(select v->>'witness' from out where k='read8')")};`,
  attempt("saveAfterDraw",man("save",2,","+lit(RULES)+",'{}'::jsonb,true")),
  // Archiv ist monoton: ein älterer Stand (Tag 7 „läuft“) überschreibt das beendete Ergebnis nicht
  `insert into res select (public.cwl_lab_sim_cwl_archive(${cid},'${SEASON}',7,${lit(steps[6].archive.group)},${lit(steps[6].archive.lineup)}))::text;`,
  "reset role;",
  `insert into out select 'lineup7',to_jsonb(state) from public.cwl_own_lineup_archives where clan_id=${cid} and day=7;`,
  `insert into out select 'match7',(select to_jsonb(m->>'state') from jsonb_array_elements(group_json->'rounds'->6->'matches') m where m->'clan'->>'tag'=clan_tag) from public.cwl_group_archives where clan_id=${cid};`,
  `insert into out select 'archives',jsonb_build_object('group',(select count(*) from public.cwl_group_archives where clan_id=${cid}),'lineups',(select count(*) from public.cwl_own_lineup_archives where clan_id=${cid}));`,
  // Ziehungen bleiben außerhalb von Simulationsclans gesperrt (Staging-Sperre ab 0009 als Trigger): Praxisclan darf kein Ergebnis speichern
  `do $$ declare c uuid; m text; l uuid; begin select id into strict l from auth.users where email='praxis@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true);
   set local role authenticated; c:=public.cwl_lab_create_practice_clan('Ziehung gesperrt','#PQ0YL29'); reset role;
   begin insert into public.cwl_goldpass_raffles(clan_id,season,clan_tag,rules,eligibility,organizer_confirmed,official) values(c,'2026-12','#PQ0YL29','{}','{}',true,'{"winnerTag":"#X"}'); m:='accepted'; exception when others then m:=sqlerrm; end;
   insert into out values('realClanDraw',to_jsonb(m)); end $$;`,
  // Fremder Testadmin (Praxiskonto): weder lesen/ziehen noch archivieren
  as("praxis@cwl.example.invalid"),"set local role authenticated;",
  attempt("outsiderRead",man("read",null)),
  attempt("outsiderArchive",`public.cwl_lab_sim_cwl_archive(${cid},'${SEASON}',1,${lit(steps[0].archive.group)},${lit(steps[0].archive.lineup)})`),
  "reset role;",
  "select 'results='||string_agg(distinct r,'|') from res;",
  "select 'OUT='||jsonb_object_agg(k,v)::text from out;","rollback;"].join("\n"));
 const o=JSON.parse(out.find(l=>l.startsWith("OUT=")).slice(4));
 assert.doesNotMatch(out.find(l=>l.startsWith("results=")),/conflicting|out_of_scope|incomplete|error/i,"Speicherfunktionen lehnten ab");
 // Unabhängige Sollwerte aus den Rohdaten der Simulation (Aufstellungen je Tag), nicht aus der Datenbank
 const final=steps.filter(r=>r.archive.state==="warEnded");assert.equal(final.length,7);
 const days=final.map(r=>({day:r.archive.day,members:r.archive.lineup.lineup.members}));
 const per={};for(const d of days)for(const m of d.members){const p=per[m.tag]??={appearances:0,attacks:0,stars:0,three:0,missed:0};p.appearances++;
  if(m.attacks.length){p.attacks++;p.stars+=m.attacks[0].stars;if(m.attacks[0].stars===3)p.three++}else p.missed++}
 const tagsAll=Object.keys(per).sort();assert.equal(tagsAll.length,15);
 const totalAttacks=Object.values(per).reduce((n,p)=>n+p.attacks,0);assert.equal(totalAttacks,7*15-1,"genau ein vergessener Angriff (Tag 3)");
 assert.equal(Object.values(per).filter(p=>p.missed===1).length,1);assert.ok(Object.values(per).every(p=>p.appearances===7));
 // Zwischenstand nach Tag 6: Beweislage unvollständig, Ziehung abgelehnt (nicht „stillschweigend“ mit 6 Tagen)
 assert.equal(o.read6.evidence.complete,false);assert.equal(o.read6.evidence.ended,6);
 assert.match(o.draw6,/goldpass_incomplete_results/);
 // Nach dem Ende von Tag 7: vollständig, Spielerwerte = Rohdaten
 const e=o.read8.evidence;assert.equal(e.complete,true);assert.equal(e.warCount,7);assert.equal(e.ended,7);assert.equal(e.players.length,15);
 for(const p of e.players){const x=per[p.tag];assert.ok(x,"unbekannter Spieler "+p.tag);
  for(const k of["appearances","attacks","stars","three","missed"])assert.equal(p[k],x[k],`${p.tag} ${k}`)}
 // Lose: base 1 + 2 je Dreifach-Stern; Summe und Zeilen unabhängig gerechnet und mit dem JS-Kern verglichen
 const want=Object.fromEntries(tagsAll.map(t=>[t,1+2*per[t].three])),total=Object.values(want).reduce((a,b)=>a+b,0);
 assert.equal(o.read8.preview.total,total);for(const r of o.read8.preview.rows)assert.equal(r.tickets,want[r.tag],r.tag);
 const enemy=Array.from({length:15},(_,i)=>sim.pt(i,"8"));
 const snap={season:SEASON,clanTag:tag,warCount:7,rounds:days.map(d=>({day:d.day,available:true,state:"warEnded",warTag:final[d.day-1].archive.lineup.warTag,teamSize:15,
  clan:{tag,members:d.members.map((m,i)=>({tag:m.tag,name:m.name,attacks:m.attacks.map(a=>({attackerTag:m.tag,defenderTag:enemy[i],stars:a.stars,destructionPercentage:a.destructionPercentage}))}))},opponent:{tag:"#8PP0",members:enemy.map(t=>({tag:t}))}}))};
 const ev=core.collectRaffleEvidence(snap,tag),pv=core.rafflePreview(ev,RULES);
 assert.equal(pv.total,total,"JS-Kern und Datenbank stimmen überein");for(const r of pv.rows)assert.equal(r.tickets,want[r.tag]);
 // Ziehung: genau eine, unveränderlich, Sieger nur aus dem Los-Pool, Zeugen-/Revisionsschutz
 assert.match(o.wrongWitness,/goldpass_revision_or_evidence_changed/);
 const off=o.draw.official;assert.ok(off&&want[off.winnerTag]>0,"Sieger muss im Pool sein");assert.ok(off.ticket>=0&&off.ticket<total);
 assert.equal(o.draw.revision,2);assert.deepEqual(o.redraw.official,off,"Wiederholung ändert das Ergebnis nicht");
 assert.match(o.saveAfterDraw,/goldpass_already_drawn/);
 // Archiv-Monotonie und Isolation
 assert.equal(o.lineup7,"warEnded");assert.equal(o.match7,"warEnded");assert.deepEqual(o.archives,{group:1,lineups:7});
 assert.match(o.realClanDraw,/nur in Simulationsclans/,"Ziehung im Praxisclan bleibt gesperrt");assert.match(o.outsiderRead,/goldpass_owner_only/);assert.match(o.outsiderArchive,/Simulationsclan/);
});
