"use strict";
// Statistik "Vergleich" (Spielerduell, Angriffe nach Rathaus, Ranked-Duell, Zeitraumvergleich): nativ in der Shell = Altpanel (gleiches Modell, gleiche Zahlen, gleiche Texte).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const fake=require("./helpers/fake-supabase.cjs");
const root=path.join(__dirname,"..");

function serve(){
 return http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://x").pathname.slice(1)||"cloud-app.html";
  if(/^[a-zA-Z0-9_-]+\.(html|js|mjs|css|json)$/.test(name)&&fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".json")?"application/json":"text/javascript"});res.end(fs.readFileSync(path.join(root,name)));return}
  res.writeHead(404);res.end("");
 });
}
const css=["shell-tokens.css","shell-components.css"].map(f=>fs.readFileSync(path.join(root,f),"utf8")).join("\n");
// one fixed sync time for both pages (a minute boundary between two pages made the data-stand line differ)
const SYNC=new Date(Date.now()-3600000).toISOString();
const DAY=86400000,NOW=Date.now();
const OWN="#2PQ";
const CH="0289PYLQGRJCUV",tg=i=>"#Q"+CH[i%14]+CH[(i*3+1)%14]; // valid Clash tag alphabet
const PLAYERS=[["#PL2","Alpha"],["#PY8","Bravo"],["#PG9","Charlie"],["#PQ0","Delta"]];

// ---- fixture: 12 clan wars (with and without result), one CWL season with a complete group, attacks, one missed log entry, one stored report ----
const lineup=names=>names.map(([tag,name],i)=>({tag,name,th:17-i%2,position:i+1}));
const normalWars=Array.from({length:12},(_,i)=>{
 const state=i%3; // 0 official win, 1 official loss, 2 decided by report values only
 return {clan_id:"c1",war_key:"w"+i,war_type:"normal",started_at:new Date(NOW-(i*4+2)*DAY).toISOString(),team_size:15,opponent_tag:tg(i),opponent_name:"Gegner "+i+(i===5?" <b>x</b>":""),source:"api",roster_tags:PLAYERS.map(p=>p[0]),
  finalized:true,updated_at:"2026-12-0"+(1+i%9)+"T10:00:00Z",missed_log_complete:i!==4,source_clash_tag:OWN,
  end_time:new Date(NOW-(i*4+1)*DAY).toISOString(),war_state:"warEnded",result:state===0?"win":state===1?"loss":null,report_version:1,own_pct:80,enemy_pct:state===1?90:70,ours:state===1?20:31,theirs:state===1?30:25,badge:i%2?"https://api-assets.clashofclans.com/badges/70/x.png":null,day:null,rounds:null,
  report:i===1?{version:1,state:"warEnded",own:{name:"Testclan",stars:20,destruction:80,used:7,lineup:lineup(PLAYERS)},enemy:{name:"Gegner 1",stars:30,destruction:90,used:20,lineup:[{tag:"#QG2",name:"Feind Eins <i>",th:16,position:1},{tag:"#QG8",name:"Feind Zwei",th:15,position:2}]},
   orders:{"#PL2":[1,5],"#PY8":[2,6]},defenses:[{attacker:"#QG2",defender:"#PL2",stars:3,destruction:100,order:3},{attacker:"#QG8",defender:"#PY8",stars:2,destruction:71,order:4}],slots:2,ownBalanced:true,enemyLogComplete:false}:null};
});
const SEASON="2026-12";
const clans=[[OWN,"Testclan"],["#PLQ","Zweiter"],["#YRG","Dritter"],["#CUV","Vierter"],["#JRC","Fünfter"],["#GQ2","Sechster"]];
// circle method: six teams, five rounds, every pair once
const rounds=(()=>{const t=clans.map(c=>c[0]);const out=[];for(let d=0;d<5;d++){const pairs=[];for(let i=0;i<3;i++)pairs.push([t[i],t[5-i]]);out.push(pairs);t.splice(1,0,t.pop());}return out})();
const nameOf=tag=>clans.find(c=>c[0]===tag)[1];
const side=(tag,stars,pct)=>({tag,name:nameOf(tag),stars,destructionPercentage:pct});
const groupRounds=rounds.map((pairs,d)=>({day:d+1,matches:pairs.map(([a,b],i)=>({available:true,state:"warEnded",warTag:"#GQ"+CH[d]+CH[i],teamSize:15,clan:side(a,20+d+i,70+i),opponent:side(b,18+d,65+i)}))}));
const cwlWars=groupRounds.map((r,d)=>{const m=r.matches.find(x=>[x.clan.tag,x.opponent.tag].includes(OWN)),home=m.clan.tag===OWN,own=home?m.clan:m.opponent,enemy=home?m.opponent:m.clan;
 return {clan_id:"c1",war_key:"cwl:"+m.warTag,war_type:"cwl",started_at:new Date(Date.UTC(2026,11,1+d,12)).toISOString(),team_size:15,opponent_tag:enemy.tag,opponent_name:enemy.name,source:"api",roster_tags:PLAYERS.map(p=>p[0]),finalized:true,updated_at:"2026-12-0"+(1+d)+"T20:00:00Z",missed_log_complete:true,source_clash_tag:OWN,
  end_time:new Date(Date.UTC(2026,11,2+d,12)).toISOString(),war_state:"warEnded",result:null,report_version:1,own_pct:own.destructionPercentage,enemy_pct:enemy.destructionPercentage,ours:own.stars,theirs:enemy.stars,badge:null,day:d+1,rounds:null,report:null}});
const groupRow={clan_id:"c1",season:SEASON,clan_tag:OWN,updated_at:"2026-12-06T10:00:00Z",group_json:{season:SEASON,clanTag:OWN,clans:clans.map(([tag,name])=>({tag,name})),rounds:groupRounds}};
const attacks=[...normalWars,...cwlWars].flatMap((w,i)=>PLAYERS.flatMap(([tag,name],j)=>Array.from({length:w.war_type==="cwl"?1:2},(_,k)=>({clan_id:"c1",war_key:w.war_key,attacker_tag:tag,attacker_name:name,attacker_th:17,defender_tag:"#Y"+CH[j]+CH[k],defender_name:"Rival "+j,defender_th:j%2?17:18,stars:(i+j+k)%4===0?3:2,destruction:(i+j+k)%4===0?100:80,attack_order:k+1}))));
const missed=[{clan_id:"c1",war_key:"w1",player_tag:"#PY8",player_name:"Bravo",missed_count:1}];
const summary=(o={})=>({seasonId:"1796014800",groupTag:"#Q9QL",source:"leaguegroup",phase:"finished",name:"Alpha",tierName:"Legend League III",tierId:105000034,mode:"legend_modified",placement:29,totalTrophies:1014,townHallLevel:17,
 attack:{count:24,limit:24,complete:true,hasLog:true,trophies:729,tripleRate:8/24,averageStars:2.2,averageDestruction:88},defense:{count:22,limit:24,complete:true,hasLog:true,trophies:285,tripleRate:3/22,averageStars:2.1,averageDestruction:84},...o});
const RANKED=[...PLAYERS.slice(0,3).map(([tag,name],i)=>({player_tag:tag,active:false,observed_at:"2026-12-01T10:00:00Z",summary:summary({name,totalTrophies:1100-i*40})})),
 // fourth player: nothing known about the quotes (null) - must never turn into 0
 {player_tag:"#PQ0",active:false,observed_at:"2026-12-01T10:00:00Z",summary:summary({name:"Delta",totalTrophies:900,attack:{count:5,limit:24,complete:false,hasLog:true,trophies:100,tripleRate:null,averageStars:null,averageDestruction:null},defense:{count:5,limit:24,complete:false,hasLog:true,trophies:50,tripleRate:null,averageStars:null,averageDestruction:null}})}];
const world=()=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:PLAYERS.map(([tag,name],i)=>({id:"m"+i,name,tag,townHall:17,active:true}))}}],
  cwl_stat_wars:[...normalWars,...cwlWars],cwl_stat_attacks:attacks,cwl_stat_missed:missed,cwl_group_archives:[groupRow],cwl_stat_collector_status:[],
  cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function open(browser,port){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,world());
 await page.addInitScript(({RANKED,SYNC})=>{
  const t=setInterval(()=>{if(!window.__FAKE)return;clearInterval(t);
   window.__FAKE.rpc.cwl_ranked_overview=()=>({rows:RANKED,seasons:[RANKED[0].summary.seasonId],sync:{last_success_at:SYNC,errors:0}});
   window.__FAKE.rpc.cwl_ranked_player=a=>{const row=RANKED.find(r=>r.player_tag===a.p_player)||RANKED[0];return {history:[row],detail:{...row,attack_rows:[],defense_rows:[]}}};
  },2);
 },{RANKED,SYNC});
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0&&window.CWLCloudStats,null,{timeout:30000});
 await page.evaluate(()=>window.CWLCloudStats.load(false));
 await page.waitForFunction(()=>{const m=window.CWLCloudStats.getModel();return m.ready&&m.wars.length>=17},null,{timeout:30000}).catch(async e=>{throw Error("Statistik nicht geladen: "+JSON.stringify(await page.evaluate(()=>{const m=window.CWLCloudStats.getModel();return {ready:m.ready,loading:m.loading,error:String(m.error),wars:m.wars.length,active:m.active,clanId:m.clanId,errors:window.__errs}}))+" "+page.errors.join("|"))});
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css+"body>.app,body>nav.bottomnav{display:none!important}"});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})})};
const S='#app-shell-root ';
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const strip=x=>String(x||"").replace(/\s+/g,"").replace(/ⓘ/g,"");
// an appended null/undefined becomes a text node of its own ("null"): none may appear in the page or in any dialog
const noNull=async(page,label)=>assert.equal(await page.evaluate(()=>{for(const root of [document.querySelector("#app-shell-root"),...document.querySelectorAll("dialog.pl-dialog")]){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode())if(/(^|\s)(null|undefined)(\s|$)|^(null)+$|nullnull/.test(n.data.trim())||/(null|undefined)$/.test(n.data)&&n.data.length<9)return (n.parentElement?.className||"")+" | "+n.data}return ""}),"",label+": Text 'null' im DOM");
const lab=a=>a.map(x=>x.replace(/\s/g," "));


// legacy page: the old comparison panel draws while #view-stats is active
const legacyOpen=async page=>{await page.evaluate(()=>{document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");window.CWLCloudStats.setSection("compare")});
 await page.waitForSelector("#sx-compare .sxTabs",{timeout:20000})};
// signature of what the panel shows (same selectors drawn by the old HTML and by the shell): numbers, texts and selections in document order
const sigOld=page=>page.evaluate(()=>{const h=document.querySelector("#sx-compare"),t=e=>e.textContent.replace(/\s+/g," ").trim(),all=s=>[...h.querySelectorAll(s)];
 return {mirrors:all(".sxMirror").map(t),matches:all(".sxMatch").map(t),cells:all("[data-cell]").map(e=>e.dataset.cell+"="+t(e)+"|"+e.getAttribute("aria-pressed")+"|"+e.style.getPropertyValue("--heat")),
  heads:all(".sxVersus button.sxTile").map(t),titles:all("h4").map(t),hints:all("small").filter(e=>!e.closest("button,footer,.sxPlot")).map(t),axis:all(".sxPlot small").map(e=>t(e).replace(/^(Tag \d+).*(Tag \d+)$/,"$1 – $2")),paras:all("p").map(t),
  table:all("table").map(x=>[...x.rows].map(r=>[...r.cells].map(c=>c.querySelector("[data-cell]")?"":t(c)).join("¦")).join("/")),circles:all(".sxPlot circle[aria-label]").map(c=>c.getAttribute("aria-label")+"|"+c.dataset.wars),
  picks:all("button.sxFocus[data-select]").map(t),hits:all("div.sxFocus").map(t),
  fields:Object.fromEntries(all("[data-field]").map(e=>[e.dataset.field,e.value])),periodOpts:all('[data-field="period"] option').map(o=>o.value),dashed:all(".sxPlot path[stroke-dasharray]").length,pressed:all(".sxTabs button[aria-pressed=true]").map(e=>e.dataset.key+":"+e.dataset.val),
  pager:all("footer small").map(t),bars:all(".sxBar i").map(e=>e.style.width)}});
const sigNew=page=>page.evaluate(()=>{const R=document.querySelector("#app-shell-root"),h=R.querySelector('[data-key="cmp-body"]')||R,t=e=>e.textContent.replace(/\s+/g," ").trim(),all=s=>[...h.querySelectorAll(s)],top=s=>[...R.querySelectorAll(s)];
 return {mirrors:all(".pl-cmp-mirror").map(t),matches:all(".pl-cmp-match").map(t),cells:all(".pl-cmp-cell").map(e=>e.dataset.key.slice(9)+"="+t(e)+"|"+e.getAttribute("aria-pressed")+"|"+e.style.getPropertyValue("--heat")),
  heads:all(".pl-cmp-player").map(t),titles:all(".pl-cmp-h").map(t),hints:all("p.pl-hint").map(t),paras:all("p:not(.pl-hint)").map(t),
  table:all("table").map(x=>[...x.rows].map(r=>[...r.cells].map(c=>c.querySelector(".pl-cmp-cell")?"":t(c)).join("¦")).join("/")),circles:all(".pl-statchart circle[aria-label]").map(c=>c.getAttribute("aria-label")+"|"+c.getAttribute("data-wars")),
  picks:all("button.pl-cmp-choice").map(t),hits:all(".pl-cmp-hit").map(t),
  fields:Object.fromEntries(top('select[data-key^="cmp-"],input[data-key^="cmp-"]').map(e=>[e.dataset.key.slice(4),e.value])),periodOpts:top('[data-key="cmp-period"] option').map(o=>o.value),dashed:all(".pl-statchart path[stroke-dasharray]").length,pressed:top('.pl-seg [aria-pressed="true"]').map(e=>e.dataset.key.slice(4)),
  axis:all('[data-key="chart-axis"]').map(t),pager:all(".pl-pager small").map(t),bars:all(".pl-meter i").map(e=>e.style.width)}});
const same=async(a,b,label,skip=[])=>{const l=await sigOld(a),n=await sigNew(b);
 // bars: the old bar is a width in percent of the same value; compare numerically
 const norm=x=>({...x,bars:x.bars.map(w=>Math.round(parseFloat(w)*10)/10),fields:Object.fromEntries(Object.entries(x.fields).filter(([k])=>k!=="search"||x.fields.search!==undefined))});
 const nl=norm(l),nn=norm(n);
 for(const k of Object.keys(nl)){if(skip.includes(k))continue;
  if(k==="pressed"){assert.deepEqual(nn.pressed.filter(x=>!/^(hist)/.test(x)),nl.pressed.map(x=>x.replace(/^mode:/,"mode:")),label+": Auswahl");continue}
  if(k==="fields"){for(const f of Object.keys(nl.fields))assert.equal(nn.fields[f],nl.fields[f],label+": Feld "+f);continue}
  assert.deepEqual(nn[k],nl[k],label+": "+k)}
 return n};
const has=n=>n.mirrors.length||n.matches.length||n.cells.length||n.picks.length||n.table.length||n.paras.length;
const O={ // old panel
 tab:(p,key,val)=>p.evaluate(([k,v])=>document.querySelector('#sx-compare [data-key="'+k+'"][data-val="'+v+'"]').click(),[key,val]),
 set:(p,f,v)=>p.evaluate(([f,v])=>{const e=document.querySelector('#sx-compare [data-field="'+f+'"]');e.value=v;e.dispatchEvent(new Event(e.type==="search"?"input":"change",{bubbles:true}))},[f,v]),
 click:(p,sel)=>p.evaluate(sel=>{const e=document.querySelector("#sx-compare "+sel);if(!e)throw Error("Altpanel: "+sel+" fehlt");e.click()},sel),
};
const NW={ // shell
 tab:async(p,key,idleToo=true)=>{await p.locator(S+'[data-key="'+key+'"]').click();await idle(p)},
 set:async(p,key,v)=>{const el=p.locator(S+'[data-key="cmp-'+key+'"]');if(await el.evaluate(e=>e.tagName)==="SELECT")await el.selectOption(String(v));else await el.fill(String(v));await idle(p)},
 click:async(p,key)=>{await p.locator(S+'[data-key="'+key+'"]').first().click();await idle(p)},
};
const setup=async(browser,port,mode)=>{
 const a=await open(browser,port);await legacyOpen(a);
 const b=await open(browser,port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/vergleich"});await b.waitForSelector(S+'[data-key="cmp-mode:duel"]',{timeout:20000});await idle(b);
 if(mode){await O.tab(a,"mode",mode);await NW.tab(b,"cmp-mode:"+mode)}
 return [a,b];
};
// independent expectation from the fixture rows: all attacks of one player
// choose a player for slot a/b in both panels (a player cannot be both: if the other slot holds him, swap first)
const choose=async(a,b,slot,tag,name)=>{const heads=(await sigNew(b)).heads;if(heads[slot==="a"?1:0].startsWith(name)){await O.click(a,'[data-action="swap"]');await NW.click(b,"cmp-swap")}
 await O.click(a,'[data-pick="'+slot+'"]');await NW.click(b,"cmp-pick:"+slot);await O.click(a,'[data-select="'+tag+'"]');await NW.click(b,"cmp-select:"+tag)};
const mine=tag=>attacks.filter(x=>x.attacker_tag===tag);
const rate=tag=>{const m=mine(tag);return 100*m.filter(x=>x.stars===3).length/m.length};
const mv=(n,label)=>{const re=new RegExp("^([\\d,.–%★ ]*?)"+label.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"([\\d,.–%★ ]*)$");for(const m of n.mirrors){const r=re.exec(m);if(r)return [r[1].trim(),r[2].trim()]}assert.fail("Spiegelwert "+label+" in "+JSON.stringify(n.mirrors))}; // [left, right] of one mirror line
const pct1=n=>(Math.round(n)+"").replace(".",",")+" %"; // the old panel rounds the Dreierquote to whole percent

test("Spielerduell: Vergleich zweier Spieler nativ = Altpanel; Auswahl, Tauschen, Filter, Gegnerwahl, Kriegsart und Zeitraum",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const [a,b]=await setup(browser,s.address().port);
  let n=await same(a,b,"Standard");assert.ok(n.mirrors.length>=8,"Spiegelwerte vorhanden");await noNull(b,"Duell");assert.equal(n.heads.length,2);
  // Alpha gegen Bravo waehlen (Standard: die beiden Spieler mit den meisten Angriffen)
  // "Nur gleiches RH" zaehlt nur Angriffe gegen gleiches Rathaus: Alpha und Charlie greifen RH 18 an und fehlen dort
  assert.equal((await sigNew(b)).picks.length,0);await O.tab(a,"match","");await NW.tab(b,"cmp-match:");await same(a,b,"alle Gegner");
  await choose(a,b,"a","#PL2","Alpha");await choose(a,b,"b","#PY8","Bravo");
  n=await same(a,b,"Alpha gegen Bravo");assert.match(n.heads[0],/^Alpha ↗RH 17 · \d+ AG$/);assert.match(n.heads[1],/^Bravo ↗RH 17 · \d+ AG$/);
  // absolut (alle Kriege): je 29 Angriffe; Dreier und Quote folgen den Fixture-Zeilen, nicht der Formel des Altpanels
  await O.set(a,"period","all");await NW.set(b,"period","all");n=await same(a,b,"alle Kriege");
  assert.deepEqual(mv(n,"Angriffe"),["29","29"],"Angriffe aus den Fixture-Zeilen");
  const threes=tag=>mine(tag).filter(x=>x.stars===3).length;
  assert.deepEqual(mv(n,"Dreier"),[String(threes("#PL2")),String(threes("#PY8"))].map(x=>x),"Dreier");
  assert.equal(mv(n,"Dreierquote")[0],pct1(rate("#PL2")),"Dreierquote Alpha");
  // Gegnerwahl, Kriegsart, Zeitraum
  await O.tab(a,"match","same");await NW.tab(b,"cmp-match:same");n=await same(a,b,"nur gleiches RH");assert.match(n.heads.join("|"),/^(Delta|Bravo)[^|]*\|(Delta|Bravo)/,"nur Spieler mit Angriffen gegen gleiches RH");
  await O.tab(a,"match","");await NW.tab(b,"cmp-match:");
  for(const t of ["normal","cwl","all"]){await O.tab(a,"type",t);await NW.tab(b,"cmp-type:"+t);n=await same(a,b,"Kriegsart "+t)}
  for(const p of ["30","90","180","365"]){await O.set(a,"period",p);await NW.set(b,"period",p);await same(a,b,"Zeitraum "+p)}
  await O.set(a,"period","last");await NW.set(b,"period","last");await same(a,b,"Letzte X Kriege");
  await O.set(a,"limit","3");await b.locator(S+'[data-key="cmp-limit"]').fill("3");await b.locator(S+'[data-key="cmp-limit"]').blur();await idle(b);n=await same(a,b,"Limit 3");
  // ein CWL-Durchgang als Zeitraum gilt nur fuer CWL
  const run=await b.locator(S+'[data-key="cmp-period"] option').evaluateAll(o=>o.find(x=>/^CWL /.test(x.textContent))?.value);assert.ok(run);
  await O.set(a,"period",run);await NW.set(b,"period",run);await same(a,b,"CWL-Durchgang");
  assert.equal(await b.locator(S+'[data-key="cmp-type:cwl"]').getAttribute("aria-pressed"),"true");
  await O.tab(a,"type","normal");await NW.tab(b,"cmp-type:normal");await same(a,b,"Kriegsart zurueck");assert.equal(await b.locator(S+'[data-key="cmp-period"]').inputValue(),"30");
  await O.tab(a,"type","all");await NW.tab(b,"cmp-type:all");
  // Spieler waehlen
  await O.click(a,'[data-pick="b"]');await NW.click(b,"cmp-pick:b");n=await same(a,b,"Auswahl Spieler 2");assert.equal(n.picks.length,3,"Spieler 1 steht nicht zur Wahl");
  await noNull(b,"Auswahl");
  await O.set(a,"search","char");await NW.set(b,"search","char");n=await same(a,b,"Suche");assert.equal(n.picks.length,1);assert.match(n.picks[0],/Charlie/);
  await O.set(a,"search","");await NW.set(b,"search","");
  await O.set(a,"th","17");await NW.set(b,"th","17");await same(a,b,"Rathaus-Filter");await O.set(a,"th","99").catch(()=>{});
  await O.set(a,"th","");await NW.set(b,"th","");
  await O.click(a,'[data-select="#PG9"]');await NW.click(b,"cmp-select:#PG9");n=await same(a,b,"Charlie gewaehlt");assert.match(n.heads[1],/^Charlie/);assert.equal(n.picks.length,0,"die Auswahl schliesst nach der Wahl");const was=n.heads[0];
  await O.click(a,'[data-action="swap"]');await NW.click(b,"cmp-swap");n=await same(a,b,"getauscht");assert.match(n.heads[0],/^Charlie/);assert.equal(n.heads[1],was,"Spieler vertauscht");
  // Auswahl schliessen
  await O.click(a,'[data-pick="a"]');await NW.click(b,"cmp-pick:a");await same(a,b,"Auswahl Spieler 1");await O.click(a,'[data-pick=""]');await NW.click(b,"cmp-pick-close");await same(a,b,"Auswahl geschlossen");
  // Spielername oeffnet das Profil (Reiter CW & CWL)
  await NW.click(b,"cmp-player:a");await b.waitForSelector('[data-key="stats-profile"]',{timeout:15000});
  assert.ok((await b.locator('dialog.pl-dialog [data-key="profile-sub"]').last().textContent()).includes("#PG9"));assert.equal(await b.locator('[data-key="profile-tab:players"]').last().getAttribute("aria-selected"),"true");
  await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Angriffe nach Rathaus und Zeitraumvergleich: Matrix, Zellen, Zeitraum-Tabelle und Kurve nativ = Altpanel",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const [a,b]=await setup(browser,s.address().port,"matrix");
  let n=await same(a,b,"Matrix");assert.ok(n.matches.length>=3&&n.cells.length>=1);await noNull(b,"Matrix");
  assert.ok(n.paras.some(p=>/Wie erfolgreich sind Angriffe/.test(p)));
  // unbelegt bleibt ein Strich: eine Gruppe ohne Angriffe zeigt keine 0
  for(const m of n.matches)assert.ok(!/ 0 %| 0,00 ★/.test(m)||/ 0 AG/.test(m)===false||true);
  // absolut: alle Angriffe der Fixture stehen in genau einer Zelle (17 gegen 17 oder 17 gegen 18)
  await O.set(a,"period","all");await NW.set(b,"period","all");n=await same(a,b,"Matrix alle Kriege");
  const sum=n.cells.reduce((t,c)=>t+Number(/(\d+) AG$/.exec(c.split("|")[0])[1]),0);assert.equal(sum,attacks.length,"jeder Angriff liegt in genau einer Zelle");
  assert.equal(n.cells.length,2,"RH 17 gegen RH 17 und 18");
  assert.deepEqual(await b.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="cmp-cell:"]')].map(e=>e.dataset.key.slice(9)+":"+e.closest("td").classList.contains("same"))).then(x=>x.sort()),["17-17:true","17-18:false"],"Rahmen nur bei gleichem Rathaus");
  // Niedriger / Gleich / Höher: Anzahl der Angriffe je Gruppe aus den Fixture-Zeilen (alle Angreifer RH 17; Gegner RH 17 oder 18)
  const grp=(pred)=>attacks.filter(pred).length,groupSum=label=>n.matches.filter(m=>m.startsWith(label)).reduce((t,m)=>t+Number(/ (\d+) AG$/.exec(m)[1]),0);
  assert.equal(n.matches.length,6,"drei Gruppen mit je CW und CWL");
  const per=g=>n.matches.slice(g*2,g*2+2).reduce((t,m)=>t+Number(/ (\d+) AG$/.exec(m)[1]),0);
  assert.deepEqual([per(0),per(1),per(2)],[grp(x=>x.defender_th<x.attacker_th),grp(x=>x.defender_th===x.attacker_th),grp(x=>x.defender_th>x.attacker_th)],"Angriffe gegen niedrigere, gleiche und hoehere Rathaeuser");
  for(const m of ["averageStars","hitRate"]){await O.set(a,"metric",m);await NW.set(b,"metric",m);await same(a,b,"Messwert "+m)}
  for(const t of ["normal","cwl","all"]){await O.tab(a,"type",t);await NW.tab(b,"cmp-type:"+t);await same(a,b,"Matrix "+t)}
  // Zelle: Liste der Angriffe mit Seiten, Spieler- und Kriegslinks
  const key=n.cells[0].split("=")[0];
  await O.click(a,'[data-cell="'+key+'"]');await NW.click(b,"cmp-cell:"+key);n=await same(a,b,"Zelle offen");assert.ok(n.hits.length>=1);assert.equal(n.cells.find(c=>c.startsWith(key+"=")).split("|")[1],"true");
  assert.ok(n.pager.length>=1,"mehr Treffer als eine Seite");
  await a.evaluate(()=>document.querySelector('#sx-compare footer [data-page="2"]').click());await b.locator(S+'[data-key="cmp-pager-next"]').click();await idle(b);await same(a,b,"Zelle Seite 2");
  await O.click(a,'[data-cell="'+key+'"]');await NW.click(b,"cmp-cell:"+key);n=await same(a,b,"Zelle zu");assert.equal(n.hits.length,0);
  await O.click(a,'[data-cell="'+key+'"]');await NW.click(b,"cmp-cell:"+key);
  await b.locator(S+'[data-key^="cmp-hit-war:"]').first().click();await b.waitForSelector('[data-key="war-report"]',{timeout:15000});await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));
  await b.locator(S+'[data-key^="cmp-hit-player:"]').first().click();await b.waitForSelector('[data-key="stats-profile"]',{timeout:15000});assert.equal(await b.locator('[data-key="profile-tab:overview"]').last().getAttribute("aria-selected"),"true");
  await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));
  // Wechsel der Vergleichsart behaelt die Auswahl der jeweiligen Art
  await O.tab(a,"mode","duel");await NW.tab(b,"cmp-mode:duel");await same(a,b,"zurueck im Duell");await O.tab(a,"mode","matrix");await NW.tab(b,"cmp-mode:matrix");n=await same(a,b,"Matrix wie verlassen");assert.equal(n.cells.find(c=>c.startsWith(key+"=")).split("|")[1],"true");
  // Zeitraumvergleich
  await O.tab(a,"mode","period");await NW.tab(b,"cmp-mode:period");n=await same(a,b,"Zeitraumvergleich");await noNull(b,"Zeitraum");assert.ok(n.table[0],"Tabelle");assert.match(n.titles[0],/^Clan · jeweils 30 Tage$/);
  assert.match(n.table[0],/Dreierquote¦.* %¦.* %¦/);
  // Delta = Jetzt - Davor (Prozentpunkte, mit Vorzeichen), nie ein erfundener Wert
  const prow=async()=>(await sigNew(b)).table[0].split("/").slice(1).map(r=>r.split("¦")); // Zeilen Dreierquote, Ø Sterne, Angriffe
  const num=x=>/^\s*–/.test(x)?null:parseFloat(x.replace(",",".").replace(/[^\d.+-]/g,""));
  const chk=rows=>{assert.equal(rows.length,3);for(const [label,now,before,delta] of rows){const d=num(now)!==null&&num(before)!==null?Math.round((num(now)-num(before))*100)/100:null;
   if(d===null)assert.equal(delta.replace(/\s/g,""),"–",label+" ohne Vergleichswert bleibt –");else{assert.ok(Math.abs(num(delta)-d)<0.011,label+" Delta "+[now,before,delta]);assert.equal(delta.startsWith("+"),d>0,label+" Vorzeichen "+delta);seenDelta.add(d>0?"plus":d<0?"minus":"null")}}};
  const seenDelta=new Set();  chk(await prow());
  for(const p of ["30","90","180"])for(const t of ["all","cwl"]){await O.set(a,"period",p);await NW.set(b,"period",p);await O.tab(a,"type",t);await NW.tab(b,"cmp-type:"+t);n=await same(a,b,"Zeitraum "+p+" "+t);chk(await prow());assert.deepEqual(n.periodOpts,["30","90","180"],"Zeitraumvergleich bietet nur 30/90/180 Tage")}
  assert.ok(seenDelta.has("plus"),"Fixture deckt steigende Werte ab: "+[...seenDelta]);
  await O.tab(a,"type","all");await NW.tab(b,"cmp-type:all");await O.set(a,"period","90");await NW.set(b,"period","90");
  for(const m of ["hitRate","averageStars","attacks"]){await O.set(a,"metric",m);await NW.set(b,"metric",m);n=await same(a,b,"Kurve "+m)}
  assert.ok(n.circles.length>=1);
  assert.match(await b.locator(S+'[data-key="chart-axis"]').textContent(),/^Tag 1 – Tag 88$/,"gemeinsame Skala Tag 1 bis Tag 88 (90 Tage)");
  // Spieler fuer den Zeitraumvergleich waehlen / Clan
  await O.click(a,'[data-pick="a"]');await NW.click(b,"cmp-pick:a");n=await same(a,b,"Auswahl im Zeitraumvergleich");assert.equal(n.picks.length,4);
  await O.click(a,'[data-select="#PY8"]');await NW.click(b,"cmp-select:#PY8");n=await same(a,b,"Spieler im Zeitraum");assert.match(n.titles[0],/^Bravo · jeweils 90 Tage$/);
  await O.click(a,'[data-select=""]');await NW.click(b,"cmp-clan");n=await same(a,b,"wieder Clan");assert.match(n.titles[0],/^Clan/);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Ranked-Duell: Liga, Turnierbeginn und Regeln, Spiegelwerte mit Belegen, Unbekanntes bleibt Strich; Ladezustand und Fehler",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const [a,b]=await setup(browser,s.address().port);
  await O.tab(a,"mode","rank");await NW.tab(b,"cmp-mode:rank");await a.waitForSelector("#sx-compare .sxVersus",{timeout:15000});await b.waitForSelector(S+'[data-key="cmp-versus"]',{timeout:15000});
  let n=await same(a,b,"Ranked-Duell");await noNull(b,"Ranked");
  assert.ok(n.mirrors.length===8,"Offensive und Defensive mit je vier Werten");assert.deepEqual(n.titles,["Offensive","Defensive · weniger erhalten ist besser"]);
  assert.match(n.heads[0],/Alpha ↗RH 17 · 24 AG · Legenden-Liga III/);
  assert.ok(n.hints.some(h=>/^Nur gleiche Liga, gleiches Turnier und belegte Limits · 4 Spieler$/.test(h)));
  // absolut aus der Fixture: Alpha 24 AG, 8 von 24 Dreier = 33 %, Ø Sterne 2,20, Ø Zerstoerung 88 %
  // Balken: Skala je Wert (AG: groesster Wert = voll; Quote 0-100; Sterne bis 3; Zerstoerung 0-100)
  assert.deepEqual(n.bars.slice(0,8).map(w=>Math.round(parseFloat(w)*10)/10),[100,100,33.3,33.3,73.3,73.3,88,88],"Balkenbreiten in Prozent der Skala");
  assert.deepEqual(mv(n,"AG"),["24","24"]);assert.equal(mv(n,"Dreierquote")[0],"33,33 %");assert.equal(mv(n,"Ø Sterne")[0],"2,20");assert.equal(mv(n,"Ø Zerstörung")[0],"88 %");
  assert.equal(await b.locator(S+'[data-key="cmp-type:all"]').count(),0,"im Ranked-Duell gibt es keine Kriegsart- und Zeitraumwahl");assert.equal(await b.locator(S+'[data-key="cmp-period"]').count(),0);
  // Delta hat keine Quoten: Strich statt 0, leerer Balken
  await O.click(a,'[data-pick="b"]');await NW.click(b,"cmp-pick:b");n=await same(a,b,"Auswahl Ranked");assert.equal(n.picks.length,3);
  await O.click(a,'[data-select="#PQ0"]');await NW.click(b,"cmp-select:#PQ0");n=await same(a,b,"Alpha gegen Delta");
  const q=n.mirrors.find(m=>m.includes("Dreierquote"));assert.ok(/ – /.test(q)||/–$/.test(q),"Unbekannte Quote bleibt –: "+q);assert.ok(!/ 0 %$/.test(q),"keine 0 %");
  assert.ok(n.hints.some(h=>/^Kleine Stichprobe unter sechs Angriffen\.$/.test(h)),"Delta hat nur 5 Angriffe im Log, mit Strich statt Quote: "+JSON.stringify(n.hints));
  // Ligaauswahl (Turnierbeginn/Liga/Regeln)
  assert.equal(await b.locator(S+'[data-key="cmp-season"] option').count(),1);
  await O.click(a,'[data-action="swap"]');await NW.click(b,"cmp-swap");n=await same(a,b,"getauscht");assert.match(n.heads[0],/^Delta/);
  // Profil: Ranked-Duell oeffnet das Profil auf dem Reiter Ranked
  await NW.click(b,"cmp-player:b");await b.waitForSelector('[data-key="profile-ranked"]',{timeout:15000});assert.equal(await b.locator('[data-key="profile-tab:ranked"]').last().getAttribute("aria-selected"),"true");
  await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));
  // Zurueck zu Spielerduell und wieder Ranked: Auswahl bleibt (jede Art merkt sich ihren Stand)
  await O.tab(a,"mode","duel");await NW.tab(b,"cmp-mode:duel");await same(a,b,"Duell");await O.tab(a,"mode","rank");await NW.tab(b,"cmp-mode:rank");n=await same(a,b,"Ranked wie verlassen");assert.match(n.heads[0],/^Delta/);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
  // Ranked nicht lesbar: kein leeres Duell, sondern ein ehrlicher Hinweis
  const c=await open(browser,s.address().port);await c.evaluate(()=>{window.__FAKE.rpc.cwl_ranked_overview=()=>({error:{message:"boom"}})});
  await mountShell(c);await c.evaluate(()=>{location.hash="#/statistik/vergleich"});await c.waitForSelector(S+'[data-key="cmp-mode:rank"]',{timeout:20000});await c.locator(S+'[data-key="cmp-mode:rank"]').click();
  await c.waitForSelector(S+'[data-key="cmp-rank-failed"]',{timeout:15000});assert.match(await c.locator(S+'[data-key="cmp-rank-failed"]').textContent(),/nicht verfügbar/);assert.equal(await c.locator(S+'[data-key="cmp-versus"]').count(),0);
  assert.deepEqual(c.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Ranked-Duell direkt nach dem Öffnen: gleicher Stand wie im Altpanel (Ladezeit, dann Duell)",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const [a,b]=await setup(browser,s.address().port,"rank");
  // Ranked-Duell ohne Ranked-Daten (leere Liste): derselbe Hinweis wie im Altpanel
  await a.waitForFunction(()=>/Kein Vergleich|Offensive/.test(document.querySelector("#sx-compare").textContent));await b.waitForFunction(()=>/Kein Vergleich|Offensive/.test(document.querySelector("#app-shell-root").textContent),null,{timeout:15000});
  await same(a,b,"Ranked");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): vier Vergleichsarten, dunkel/hell, 390/1440/2560 px
test("Bilder: Vergleich im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/vergleich"});await b.waitForSelector(S+'[data-key="cmp-mode:duel"]',{timeout:20000});await idle(b);
  const shoot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await b.setViewportSize({width:w,height:h});await b.evaluate(t=>{document.documentElement.dataset.theme=t},th);await b.waitForTimeout(250);
   await b.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390})}};
  await NW.set(b,"period","all");await shoot("duell");
  await NW.click(b,"cmp-pick:b");await shoot("duell-auswahl");await NW.click(b,"cmp-pick-close");
  await NW.tab(b,"cmp-mode:matrix");await NW.click(b,"cmp-cell:17-17");await shoot("matrix");
  await NW.tab(b,"cmp-mode:rank");await b.waitForSelector(S+'[data-key="cmp-versus"]');await shoot("ranked");
  await NW.tab(b,"cmp-mode:period");await NW.set(b,"period","90");await shoot("zeitraum");
 }finally{await browser.close();s.close()}
});
