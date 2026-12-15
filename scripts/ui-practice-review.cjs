// Run from the repository root. Read only static app assets. No external traffic.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const engine=require("playwright")[process.env.CWL_TEST_BROWSER||"chromium"];
const base=path.resolve(process.argv[2]||"."),out=path.resolve(process.argv[3]||"ux-screenshots");
const before=process.argv.includes("--before");
fs.mkdirSync(out,{recursive:true});
const delta=process.argv.includes("--delta");
const praxis=process.argv.includes("--praxis");
async function fixture({theme,width,delta,praxis,beforeFixture}){
  window.CWLStartup?.finish?.();
  document.body.classList.add("cloud-mode");
  document.documentElement.dataset.theme=theme;
  window.show=id=>{
    document.querySelectorAll(".view.active,[data-view].active").forEach(el=>el.classList.remove("active"));
    document.getElementById("view-"+id).classList.add("active");
    document.querySelector('[data-view="'+id+'"]')?.classList.add("active");
    scrollTo(0,0);
  };
  window.show("stats");
  document.querySelector("#statsNav").hidden=false;
  const {createCloudStats}=await import("./cwl-stats.mjs");
  const alphabet="0289PYLQGRJCUV", members=Array.from({length:52},(_,i)=>({
    playerTag:"#YQ"+alphabet[Math.floor(i/14)]+alphabet[i%14],
    name:["Morgenstern","Waldkauz","Mond mit einem sehr langen Namen","Fluss","Stern"][i%5]+" "+(i+1),townHall:16+i%4
  }));
  const tags=members.map(m=>m.playerTag), now=Date.now();
  const wars=Array.from({length:216},(_,i)=>({war_key:"w"+i,war_type:"normal",started_at:new Date(now-(i+1)*86400000).toISOString(),
    team_size:50,source:"import",finalized:i!==215,roster_tags:tags,missed_log_complete:true,opponent_name:"Team "+i}));
  const attacks=wars.slice(0,8).flatMap((w,j)=>members.map((m,i)=>({war_key:w.war_key,attacker_tag:m.playerTag,defender_tag:"#Q"+i,
    attacker_name:m.name,attacker_th:praxis && j===0?null:m.townHall,defender_th:17,stars:(i+j)%3?3:2,destruction:praxis && j===0?null:95,attack_order:i+1})));
  const side=(count,triples)=>({count,limit:12,trophies:210,averageStars:2.5,starSamples:count,averageDestruction:91,
    destructionSamples:count,tripleSamples:count,tripleRate:triples/count,triples});
  const rows=members.slice(0,46).map((m,i)=>({player_tag:m.playerTag,active:true,state:"ok",observed_at:new Date(now-300000).toISOString(),
    summary:{seasonId:String(Math.floor(now/1000)-86400),phase:"active",source:"leaguegroup",groupTag:"#YQ2",mode:"legend_modified",
      name:m.name,tierId:i<32?105000034:105000035,tierName:i<32?"Legend League III":"Legend League II",
      totalTrophies:1000-i*4,calculatedPlacement:i+1,townHallLevel:m.townHall,attack:side(10,7),defense:side(8,3)}}));
  window.clan="A";
  window.prev=String(Number(rows[0].summary.seasonId)-7*86400);
  window.reads=[];
  const finals=rows.slice(0,10).map((r,i)=>({...r,active:false,summary:{...r.summary,
    seasonId:window.prev,phase:"finished",groupTag:"#YQ8",
    attack:{...side(i?23:24,14),limit:24},defense:{...side(i<3?21:22,8),limit:24}}}));
  const live=rows.slice(0,25).map((r,i)=>({...r,summary:{...r.summary,
    ...(i<18?{tierId:105000026+i%8,tierName:"Liga "+(26+i%8),mode:"ranked"}:{}),
    attack:{...r.summary.attack,limit:null},defense:{...r.summary.defense,limit:null}}}));
  const few=live.map((r,i)=>({...r,summary:{...r.summary,
    attack:i===0?{...side(2,1),limit:null}:{count:0,limit:null},
    defense:{count:0,limit:null}}}));
  const currentKey=rows[0].summary.seasonId;
  const nextKey=String(Number(currentKey)+7*86400);
  const nextRows=few.map(r=>({...r,observed_at:new Date(now+7*86400000).toISOString(),
    summary:{...r.summary,seasonId:nextKey}}));
  const nextFinals=finals.map((r,i)=>({...r,observed_at:new Date(now+7*86400000).toISOString(),
    summary:{...r.summary,seasonId:currentKey,placement:i+1,totalTrophies:i===1?1500:r.summary.totalTrophies}}));
  const sb={from(name){
    const data=name==="cwl_stat_wars"?wars:name==="cwl_stat_attacks"?attacks:name==="cwl_stat_collector_status"?[{last_success_at:new Date(now-60000).toISOString()}]:[];
    return {select(){return this},eq(){return this},order(){return this},limit(){return {data}},range(a,b){return {data:data.slice(a,b+1)}}};
  },async rpc(name,p){
    if(delta){
      if(name==="cwl_ranked_player"){
        window.detailRequest=p;
        if(praxis && p.p_season===currentKey && window.mode==="rollover")
          return {data:{detail:nextFinals.find(r=>r.player_tag===p.p_player),history:nextFinals}};
        const source=praxis && p.p_season!==window.prev ? (window.mode==="current"?rows:live) : finals;
        return {data:{detail:source.find(r=>r.player_tag===p.p_player),history:source}};
      }
      window.reads.push(p.p_season);
      if(p.p_clan!=="A")return {data:{rows:[],seasons:[]}};
      const seasons=[rows[0].summary.seasonId,window.prev,String(Number(window.prev)-7*86400)];
      if(praxis && ["rollover","pending"].includes(window.mode)){
        if(!p.p_season)return {data:{rows:nextRows,seasons:[nextKey,...seasons]}};
        if(p.p_season===currentKey)return {data:{rows:window.mode==="pending"?[]:nextFinals,seasons}};
      }
      if(!p.p_season){
        if(praxis && !beforeFixture){
          if(window.mode==="emptyLive")return {data:{rows:few.map(r=>({...r,summary:{...r.summary,attack:{count:0,limit:null}}})),seasons}};
          if(window.mode!=="current")return {data:{rows:few,seasons}};
        }
        if(praxis && window.mode==="current")return {data:{rows,seasons}};
        return {data:{rows:live,seasons}};
      }
      if(window.mode==="delay")await new Promise(resolve=>window.release=resolve);
      if(window.mode==="error")throw Error("offline");
      if(window.mode==="stale")return {data:{rows:finals.map(r=>({...r,observed_at:new Date(now-600000).toISOString()})),seasons}};
      return {data:{rows:window.mode==="empty"?[]:praxis && window.mode==="small"?finals.map((r,i)=>({...r,summary:{...r.summary,totalTrophies:i<2?1000:r.summary.totalTrophies,attack:{...side(1,1),limit:24,destructionSamples:i?1:0},defense:{...side(0,0),limit:24}}})):finals,seasons}};
    }
    if(name==="cwl_ranked_player"){
      const detail=rows.find(r=>r.player_tag===p.p_player);
      return {data:{detail,history:[detail]}};
    }
    const ranked=window.reorder?rows.map((r,i)=>i===25?{...r,summary:{...r.summary,totalTrophies:890}}:r):rows;
    return {data:{rows:window.partial?[{...rows[0],summary:{...rows[0].summary,attack:{...side(1,1),limit:null}}}]:ranked,seasons:[rows[0].summary.seasonId]}};
  }};
  window.stats=createCloudStats({sb,context:()=>({active:true,clanId:window.clan,role:width>1000?"owner":"viewer",memberTags:tags,memberProfiles:members}),notify(){}});
  await window.stats.load();
}
async function evidence(browser,width,theme){
 const height=width===390?844:width===3440?1440:width<500?810:width>=1920?1080:900;
 const page=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block"});
 const errors=[];
 page.setDefaultTimeout(20000);
 page.on("console",m=>{if(m.type()==="error")console.log("console",m.text().slice(0,120))});
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{
   const url=new URL(route.request().url()),file=url.pathname.slice(1);
   // Do not request external decoration in the isolated comparison.
   if(url.hostname==="assets.clashk.ing" && route.request().resourceType()==="image")
     return route.fulfill({status:204});
   if(url.hostname==="plan.test" && ["cloud-manifest.webmanifest","brand-icon-192.png","brand-mark.svg"].includes(file))
     return route.fulfill({path:path.join(base,file)});
   if(url.hostname!=="plan.test" || !/^[a-z0-9-]+\.(m?js|html|css)$/.test(file) || !fs.existsSync(path.join(base,file))){console.log("blocked",url.hostname,file);return route.abort()}
   return route.fulfill({contentType:file.endsWith(".css")?"text/css":file.endsWith(".html")?"text/html":"text/javascript",
     body:file==="cloud-sync.mjs"?"export {};":fs.readFileSync(path.join(base,file),"utf8")});
 });
 await page.goto("https://plan.test/cloud-app.html");
 await page.evaluate(fixture,{width,theme,delta:delta||praxis,praxis,beforeFixture:before});
 const click=s=>page.locator(s).first()[width<500?"tap":"click"](),tab=t=>click('[data-stats-section="'+t+'"]');
 const shot=async label=>{await page.waitForTimeout(100);await page.screenshot({path:path.join(out,width+"-"+label+".png")})};
 const check=async label=>{
   const metrics=await page.evaluate(()=>{
     const controls=[...document.querySelectorAll("#view-stats :is(select,input,.sxTabs button,.stats-section-tab)")].filter(e=>e.offsetWidth);
     const rect=e=>e.getBoundingClientRect();
     const low=controls.filter(e=>rect(e).height<43.99).map(e=>[e.outerHTML.slice(0,55),rect(e).height]);
     const centers=controls.filter(e=>e.matches("select")).flatMap(e=>controls.filter(b=>b!==e && Math.abs(rect(e).y-rect(b).y)<12 &&
       (Math.abs(rect(e).height-rect(b).height)>2 || Math.abs(rect(e).y+rect(e).height/2-rect(b).y-rect(b).height/2)>2)).map(b=>[e.ariaLabel,b.textContent.slice(0,10)]));
     return {overflow:document.documentElement.scrollWidth-innerWidth,header:rect(document.querySelector(".stats-header")).height,low,centers};
   });
   console.log(width,label,JSON.stringify(metrics));
   if(!before){assert.ok(metrics.overflow<=1);if(width<=430){assert.deepEqual(metrics.low,[]);assert.deepEqual(metrics.centers,[])}}
 };
 if(praxis){
   await reviewPraxis(page,width,shot,tab,check);
   assert.deepEqual(errors,[]);
   console.log(width,"praxis passed",errors);
   return page.close();
 }
 if(delta){
   await reviewDelta(page,width,shot,tab,click,check);
   assert.deepEqual(errors,[]);
   console.log(width,"delta passed, page errors",errors);
   return page.close();
 }
 await page.waitForSelector("#sx-rank select",{state:"attached"});
 const capture=[390,1366,3440].includes(width);
 if(capture){
   await page.locator("#sx-rank").evaluate(e=>e.scrollIntoView({block:"center"}));
   await shot("overview");
   if(!before){
     await click('[data-action=leader]');await page.locator(".ranked-detail-name").getByText("Mond",{exact:false}).waitFor();
     await click('[data-ranked-action=back]');await page.waitForSelector("#sx-rank");
   }
 }
 for(const name of ["overview","players","form","compare","history","ranked"]){
   await tab(name);
   if(name==="ranked")await page.waitForSelector("[data-ranked-action=player]");
   await page.evaluate(()=>scrollTo(0,0));
   await check(name);
   if((capture || width===320) && ["players","ranked"].includes(name))await shot(name);
   if(width===320 && !before && name==="ranked"){
     for(const field of ["season","sort"]){
       assert.equal(await page.locator('[data-ranked-filter="'+field+'"]').evaluate(e=>
         e.offsetWidth>=e.closest(".ranked-filter-fields").clientWidth-2),true);
     }
   }
   if(name==="players" && width===390 && !before){
     const picker=page.locator("#sx-players select[data-field=period]").first();
     for(const index of [1,0,1]){
       await picker.selectOption({index});
       assert.ok(await picker.evaluate(e=>document.activeElement!==e));
     }
   }
   {
     await page.evaluate(()=>document.querySelector("#statsRefresh").click());
     await page.waitForSelector('#statsReadStatus[data-state=status]');
     assert.ok(await page.locator('[data-stats-panel="'+name+'"]').isVisible());
   }
 }
 if(capture){
   if(width===390 && !before){
     for(const mode of ["attack","defense","all"]){
       await click("[data-ranked-action=mode][data-value="+mode+"]");
       const deep=page.locator("[data-ranked-action=tournament]").nth(25);
       await deep.evaluate(e=>e.scrollIntoView({block:"center"}));
       const start=await deep.boundingBox(),key=await deep.getAttribute("data-key");
       await deep.tap();
       await page.waitForSelector(".ranked-detail-name");
       await page.evaluate(sortChanged=>{
         window.reorder=sortChanged;
         document.querySelector("#statsRefresh").click();
       },mode==="all");
       await page.waitForSelector('#statsReadStatus[data-state=status]');
       await click("[data-ranked-action=back]");
       const returned=mode==="all"?page.locator("[data-ranked-action=tournament]").nth(27):deep;
       assert.equal(await returned.getAttribute("data-key"),key);
       assert.equal(await returned.evaluate(e=>document.activeElement===e),true);
       assert.ok(Math.abs((await returned.boundingBox()).y-start.y)<3);
       await click("[data-ranked-action=player]");
       await page.waitForSelector("dialog[open]");
       await page.keyboard.press("Escape");await page.waitForSelector("dialog[open]",{state:"hidden"});
     }
   }
   await click("[data-ranked-action=player]");await page.waitForSelector("dialog[open]");await check("profile");await shot("profile");
   if(before)await click('#sx-profile [data-action=ranked]');
   else {await page.keyboard.press("Escape");await page.waitForSelector("dialog[open]",{state:"hidden"});await click("[data-ranked-action=tournament]")}
   await page.waitForSelector(".ranked-detail-name");
   if(!before){
     await page.locator(".ranked-headline-metrics").getByText("Gruppenrang",{exact:true}).waitFor();
     assert.ok(await page.locator(".ranked-headline-metrics dd").evaluateAll(items=>
       items.length===6 && items.every(e=>e.scrollWidth<=e.clientWidth+1)));
   }
   await shot("detail");
   await click("[data-ranked-action=back]");
   await tab("overview");
   await page.evaluate(()=>{window.partial=true;document.querySelector("#statsRefresh").click()});
   await page.waitForSelector('#statsReadStatus[data-state=status]');
   await page.locator("#sx-rank").evaluate(e=>e.scrollIntoView({block:"center"}));await shot("partial");
   await otherViews(page,shot,before);
 }
 if(width>=1100){
   await page.evaluate(()=>(window.show("stats"), document.body.classList.add("sidebar-collapsed")));
   await check("sidebar-collapsed");
   if(width===1366 || width===3440){
     await shot("sidebar");
     await page.setViewportSize({width:width/2,height:height/2});
     await check("200%-reflow");await shot("reflow");
   }
 }
 console.log(width,"page errors",errors);
 assert.deepEqual(errors,[]);
 await page.close();
}
async function reviewPraxis(page,width,shot,tab,check){
 const tile=page.locator("#sx-rank");
 const shotTile=async label=>{
   await tile.evaluate(e=>{e.scrollIntoView({block:"start"});scrollBy(0,-86)});
   await shot(label);
 };
 await tile.getByText(before?/231 Angriffe ausgewertet/:/2 Angriffe ausgewertet/).waitFor();
 await check("overview");
 if([390,1366].includes(width))await shotTile("ranked-aktuell");
 if(!before && width===390){
   const award=tile.locator(".sxRankHonor"),weeks=tile.locator(".sxRankWeeks");
   await award.waitFor();
   assert.match(await award.innerText(),/Bester Spieler · Woche ab/);
   const oldWeek=await award.getAttribute("data-week");
   const historic=weeks.getByRole("button",{name:"Abgeschlossene Woche"});
   const current=weeks.getByRole("button",{name:"Aktuelle Woche"});
   assert.match(await tile.innerText(),/50 %/);
   assert.doesNotMatch(await tile.innerText(),/vorläufig|Letzte Meldung|unvollständig|keine vergleichbare Gruppe/i);
   assert.match(await tile.locator(".sxRankMetric").nth(1).innerText(),/–/);
   const tiers=tile.locator('details[data-ranked-details="tiers"]');
   await tiers.locator("summary").tap();
   assert.equal(await tile.locator(".sxTierBars li:visible").count(),9);
   async function refresh(mode,state="status"){
     await page.evaluate(mode=>{window.mode=mode;document.querySelector("#statsRefresh").click()},mode);
     await page.waitForSelector('#statsReadStatus[data-state='+state+']');
   }
   await refresh("emptyLive");
   await tile.getByText(/231 Angriffe ausgewertet/).waitFor();
   await current.tap();
   await tile.getByText("Keine Kampfwerte für diese Woche.").waitFor();
   await historic.press("Enter");
   assert.equal(await historic.evaluate(e=>document.activeElement===e),true);
   assert.equal(await award.getAttribute("data-week"),oldWeek);
   await tiers.locator("summary").tap();
   await shotTile("ranked-vorwoche");
   await refresh("error","error");
   assert.match(await tile.innerText(),/Gespeicherter Stand/);
   assert.equal(await historic.getAttribute("aria-disabled"),"true");
   await refresh("current");
   assert.equal(await historic.getAttribute("aria-disabled"),"true");
   await current.tap();
   const performance=tile.locator('details[data-ranked-details="performance"]');
   await performance.locator("summary").click();
   await tile.locator("select").selectOption({index:1});
   assert.match(await tile.locator(".sxRankBasis").innerText(),/Legenden-Liga II/);
   await historic.tap();
   await current.tap();
   await refresh("current");
   assert.match(await tile.locator(".sxRankBasis").innerText(),/Legenden-Liga II/);
   await page.clock.setFixedTime(new Date(Date.now()+7*86400000));
   await refresh("pending");
   assert.equal(await award.getAttribute("data-week"),oldWeek);
   await refresh("rollover");
   assert.notEqual(await award.getAttribute("data-week"),oldWeek);
   assert.match(await award.innerText(),/Waldkauz 2/);
   const target=await award.getAttribute("data-week");
   await award.tap();
   await page.locator(".ranked-detail-name").waitFor();
   await page.waitForFunction(()=>window.detailRequest);
   assert.equal(await page.evaluate(()=>window.detailRequest.p_season),target);
   await page.locator("[data-ranked-action=back]").click();
   await tile.waitFor();
   await page.evaluate(async()=>{window.clan="B";window.stats.reset();await window.stats.load()});
   await tile.getByText(/Keine Teilnehmer/).waitFor();
   assert.equal(await award.count(),0);
   await page.evaluate(async()=>{window.clan="A";window.mode="rollover";window.stats.reset();await window.stats.load()});
 }

 await tab("ranked");
 const name=page.locator('[data-ranked-action=player]').first(), detail=page.locator('[data-ranked-action=tournament]').first();
 await name.waitFor();
 await check("ranked");
 const cue=async(action,selector)=>{
   const target=selector?action.locator(selector):action;
   await page.mouse.move(0,0);
   const idle=await target.evaluate(e=>getComputedStyle(e).color);
   await action.hover();
   if(!before)assert.ok(await target.evaluate((e,idle)=>{
     const css=getComputedStyle(e);
     const probe=document.createElement("span");
     probe.style.color="var(--primary)";
     e.append(probe);
     const expected=getComputedStyle(probe).color;
     probe.remove();
     return css.color===expected && css.color!==idle && css.textDecorationLine==="none";
   },idle));
 };
 const hover=async (action,label)=>{
   await action.scrollIntoViewIfNeeded();
   const row=action.locator(".."),box=await row.boundingBox();
   const selector=label==="ranked-name"?".ranked-player-name":label==="ranked-turnier"?".ranked-chevron":".sxPlayerLabel";
   await cue(action,selector);
   if(!before){
     assert.deepEqual(await row.boundingBox(),box);
     assert.equal(await action.evaluate(e=>getComputedStyle(e).backgroundColor),"rgba(0, 0, 0, 0)");
   }
 };
 if(width===1366){
   await hover(name,"ranked-name");
   await hover(detail,"ranked-turnier");
   await name.focus();await page.keyboard.press("Tab");
   assert.ok(await detail.evaluate(e=>e===document.activeElement));
 }
 if([390,1366,768].includes(width)){
   await name[width===390?"tap":"click"]();
   const dialog=page.locator("#sx-profile"),header=dialog.locator("header").first();
   await dialog.waitFor();
   const grip=()=>header.evaluate(e=>getComputedStyle(e,"::before").content);
   if(width===390)assert.equal(await grip(),"none");
   if(width===1366){

     if(!before){
       const box=await header.boundingBox();
       const point={x:box.x+box.width/2,y:box.y+10};
       const start=await dialog.boundingBox();
       await page.mouse.move(point.x,point.y);await page.mouse.down();
       await page.mouse.move(0,0,{steps:4});
       assert.ok(await dialog.evaluate(e=>e.classList.contains("sxDragging")));
       const moved=await dialog.boundingBox();
       assert.ok(moved.x>=-1 && moved.y>=-1 && moved.x<start.x);
       await dialog.dispatchEvent("pointercancel");
       await page.mouse.up();
       assert.ok(await dialog.evaluate(e=>!e.classList.contains("sxDragging")));
       await page.setViewportSize({width:1024,height:900});
       await page.waitForFunction(()=>document.querySelector("#sx-profile").style.transform==="");
       await page.setViewportSize({width,height:900});
     }
   }

   await dialog.locator('[data-action=close]').click();
   await dialog.waitFor({state:"hidden"});
   if(width===1366)assert.ok(await name.evaluate(e=>e===document.activeElement));
   if(!before){
     const key=JSON.parse(await detail.getAttribute("data-key"));
     await detail[width===390?"tap":"click"]();
     await page.locator(".ranked-detail-name").waitFor();
     await page.waitForFunction(()=>window.detailRequest);
     assert.deepEqual(await page.evaluate(()=>[window.detailRequest.p_player,window.detailRequest.p_season,window.detailRequest.p_group]),key);
     assert.equal(await dialog.isVisible(),false);
     await page.locator("[data-ranked-action=back]").click();
     await detail.waitFor();
   }
 }
 for(const section of ["players","form"]){
   await tab(section);
   const panel=page.locator("#sx-"+section),row=panel.locator(".sxRecord").filter({has:page.locator("[data-note]")}).first();
   await panel.locator(".sxRecord").first().waitFor();
   await check(section);
   if(width!==1366)continue;
   await hover(row.locator(".sxRow"),section+"-hauptaktion");
   const info=row.locator("[data-note]");
   await cue(info);
   if(section==="form"){
     assert.ok(await panel.locator("select").first().evaluate(e=>{
       const css=getComputedStyle(e);
       return css.appearance==="none" && css.colorScheme==="dark";
     }));
     assert.ok(await info.evaluate(e=>e.matches(":hover") && getComputedStyle(e).textDecorationLine==="none"));
     await shot("form-info-hover");
   }
   if(!before){
     await row.locator(".sxRow").focus();
     await page.keyboard.press("Tab");
     assert.ok(await info.evaluate(e=>e===document.activeElement && e.matches(":focus-visible") && getComputedStyle(e).outlineStyle==="solid"));
     await info.press("Enter");
     await row.locator(".sxTip").waitFor();
     assert.equal(await page.locator("#sx-profile").isVisible(),false);
     await row.locator(".sxTip button").click();
     if(section==="form"){
       const curve=row.locator("[data-curve]");
       await cue(curve);
       assert.ok(await curve.evaluate(e=>e.matches(":hover") && getComputedStyle(e).textDecorationLine==="none"));
       await shot("form-verlauf-hover");
       await info.focus();
       await page.keyboard.press("Tab");
       assert.ok(await curve.evaluate(e=>e===document.activeElement && e.matches(":focus-visible") && getComputedStyle(e).outlineStyle==="solid"));
       await curve.press("Space");
       assert.equal(await curve.getAttribute("aria-expanded"),"true");
       assert.equal(await page.locator("#sx-profile").isVisible(),false);
     }
   }else if(section==="form"){
     await row.locator("[data-curve]").hover();await shot("form-verlauf");
   }
 }
 assert.equal(await page.locator(".sxRecord button button,.ranked-leaderboard button button").count(),0);
}
async function reviewDelta(page,width,shot,tab,click,check){
 const tile=page.locator("#sx-rank");
 const focusTile=()=>tile.evaluate(e=>{e.scrollIntoView({block:"start"});scrollBy(0,-86)});
 if(width===320){
   await tab("ranked");await page.waitForSelector("[data-ranked-action=player]");
   await check("ranked");await shot("ranked");
   if(!before)assert.ok(await page.locator(".ranked-filter-fields :is(input,select)").evaluateAll(els=>{
     const probe=document.createElement("span");
     probe.style.backgroundColor="var(--card)";
     document.body.append(probe);
     const expected=getComputedStyle(probe).backgroundColor;
     probe.remove();
     return els.length===5 && els.every(el=>getComputedStyle(el).backgroundColor===expected);
   }));
   return;
 }
 await tile.getByText(before?/Einzel|bestätigt/:/231 Angriffe ausgewertet/).first().waitFor();
 await focusTile();await check("overview");await shot("overview");
 if(before)return;
 const text=await tile.innerText();
 for(const pattern of [/25 bestätigte Teilnehmer/,/217 Verteidigungen ausgewertet/,/Abgeschlossen/,/10 Spieler/,/Legenden-Liga III/])assert.match(text,pattern);
 const prev=await page.evaluate(()=>window.prev);
 assert.deepEqual(await page.evaluate(()=>window.reads),[null,prev]);
 if(width===390){
   await page.locator(".sxLeader").evaluate(e=>e.scrollIntoView({block:"center"}));
   await shot("leader");
 }
 await click("[data-action=leader]");
 await page.waitForFunction(()=>window.detailRequest);
 assert.deepEqual(await page.evaluate(()=>[window.detailRequest.p_season,window.detailRequest.p_group]),[prev,"#YQ8"]);
 await click("[data-ranked-action=back]");await tile.waitFor();
 await page.evaluate(()=>{window.stats.render();window.stats.render()});
 assert.deepEqual(await page.evaluate(()=>window.reads),[null,prev]);
 if(width!==390)return;
 const refresh=async(mode,state)=>{
   await page.evaluate(mode=>{
     window.mode=mode;
     document.querySelector("#statsRefresh").click();document.querySelector("#statsRefresh").click();
   },mode);
   if(state)await page.waitForSelector('#statsReadStatus[data-state='+state+']');
 };
 await refresh("error","error");
 assert.match(await tile.innerText(),/Gespeicherter Stand/);
 await focusTile();await shot("stale");
 await refresh("stale","error");
 assert.match(await tile.innerText(),/Gespeicherter Stand/);
 await refresh("empty","status");
 assert.doesNotMatch(await tile.innerText(),/231 Angriffe|Abgeschlossen/);
 await refresh("ok","status");
 await tile.getByText(/231 Angriffe/).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.reads),Array(5).fill([null,prev]).flat());
 await tab("ranked");
 await page.locator("[data-ranked-filter=season]").selectOption(prev);
 await page.locator(".ranked-list-status").getByText(/10 Spieler/).waitFor();
 await refresh("ok","status");
 assert.equal(await page.evaluate(()=>window.reads.length),12);
 await tab("overview");
 await refresh("delay");
 await page.waitForFunction(()=>window.release);
 await page.evaluate(async()=>{window.clan="B";window.stats.reset();await window.stats.load();window.release()});
 await tile.getByText(/keine aktuelle Turnierwoche/i).waitFor();
 assert.doesNotMatch(await tile.innerText(),/231 Angriffe|25 bestätigte Teilnehmer/);
 await raffleViews(page,shot,true);
}
async function checkDisclosure(page,selector,button,reply){
 const disclosure=page.locator(selector).first();
 await disclosure.evaluate(e=>{e.open=true;e.querySelector("summary").focus();e.scrollIntoView({block:"center"})});
 const pos=await page.evaluate(()=>scrollY);
 await page.locator(button).first().evaluate(e=>e.click());
 const verify=async()=>{
   assert.ok(await disclosure.evaluate(e=>e.open && e.querySelector("summary")===document.activeElement));
   assert.ok(Math.abs((await page.evaluate(()=>scrollY))-pos)<=2);
 };
 await verify();
 await page.evaluate(reply);
 await page.waitForSelector(button+":enabled");
 await verify();
}
async function otherViews(page,shot,before){
 await page.evaluate(async()=>{
   window.show("plan");
   const ctx={active:true,clanId:"A",hasClanTag:true,clanTag:"#2PYL",role:"viewer",profile:{members:[],locks:[],config:{slots:15,days:5}}};
   const {createCwlLive}=await import("./cwl-live.mjs");
   const {createCurrentWarOverview}=await import("./cwl-current-war.mjs");
   const overview=createCurrentWarOverview({context:()=>ctx,refresh(){}});
   const team=name=>({name,stars:5,destructionPercentage:80,members:[{name:"Nova",tag:"#YQP",townHallLevel:17,attacks:[]}]});
   const data={ok:true,active:false,currentWar:{state:"inWar",attacksPerMember:2,teamSize:1,clan:team("Sternenbund"),opponent:team("Eichenwald")}};
   const live=createCwlLive({sb:{functions:{invoke:async()=>({data})}},context:()=>ctx,storage:{},notify(){},onStatus(){}});
   live.start();overview.update(data);
   const bar=document.querySelector("#strategicPublishedStatus");
   bar.hidden=false;bar.querySelector("span").textContent="Standardplan aktiv · Intelligente Automatik aus";
 });
 await page.waitForSelector(".plan-between-cwl-mode");
 assert.equal(await page.locator("#strategicPublishedStatus").isVisible(),before);
 await shot("pause");
 await raffleViews(page,shot,false);
}
async function raffleViews(page,shot,onlyRefresh){
 await page.evaluate(async()=>{
   window.show("activity-goldpass");
   const {createActivityCampaignView}=await import("./cwl-activity-campaign-view.mjs");
   const root=document.querySelector("#activityGoldpassContent");
   window.record={id:"test",title:"Winterrunde",start:"2026-12-10",end:"2027-01-05",today:"2026-12-15",rules:[{metric:"donations",minimum:100}],rows:[],pool:[],qualified:0,unknown:0,revision:1};
   window.grind=createActivityCampaignView({root,getContext:()=>({owner:true,clanId:"A",clanTag:"#2PYL"}),
     api:async()=>new Promise((resolve,reject)=>{window.reply=resolve;window.fail=reject})});
   window.grind.open();
 });
 await page.evaluate(()=>window.reply([window.record]));
 await page.locator(".grind-saved-picker").selectOption("test");
 if(!onlyRefresh)await shot("grind-initial");
 if(!before){
   await page.emulateMedia({reducedMotion:"reduce"});
   assert.equal(await page.locator(".cwl-read-start").evaluate(e=>getComputedStyle(e,"::before").animationName),"none");
   await page.emulateMedia({reducedMotion:"no-preference"});
 }
 await page.evaluate(()=>window.reply(window.record));
 if(onlyRefresh){
   await page.locator(".grind-owner-nav button").last().click();
   await checkDisclosure(page,".grind-owner-tracking-info",".grind-owner-toolbar button:last-child",()=>window.reply([window.record]));
   const reload=page.locator("[data-grind-reload]");
   await reload.focus();
   await reload.press("Enter");
   await page.evaluate(()=>window.reply(window.record));
   await page.waitForSelector("[data-grind-reload]:enabled");
   assert.equal(await reload.evaluate(e=>document.activeElement===e),true);
   assert.equal(await page.locator(".grind-owner-tracking-info").evaluate(e=>e.open),true);
   await shot("grind-disclosure");
 }else{
 await page.locator(".grind-owner-toolbar button").last().click();
 await shot("grind-refresh");await page.evaluate(()=>window.fail(Error("offline")));await shot("grind-error");
 }
 await page.evaluate(async()=>{
   window.show("goldpass");
   const {createGoldpassPreview}=await import("./cwl-goldpass-view.mjs");
   createGoldpassPreview({root:document.querySelector("#goldpassContent"),getContext:()=>({owner:true,clanId:"A",clanTag:"#2PYL"}),
     getProfile:()=>({}),api:async()=>{
       const {DEFAULT_RAFFLE_RULES,rafflePreview}=await import("./cwl-goldpass-core.mjs");
       const evidence={complete:true,warCount:5,ended:5,players:[{tag:"#2PYL",name:"Nova",appearances:5,attacks:5,stars:15,one:0,two:0,three:5,missed:0}]};
       return {revision:0,eligibility:{},rules:DEFAULT_RAFFLE_RULES,evidence,preview:rafflePreview(evidence,DEFAULT_RAFFLE_RULES,{}),witness:"test"};
     },listSeasons:()=>new Promise((resolve,reject)=>{window.reply=resolve;window.fail=reject})}).open();
 });
 if(!onlyRefresh){
 await shot("cwl-initial");await page.evaluate(()=>window.fail(Error("offline")));await shot("cwl-error");
 await page.locator("#goldpassContent button").first().click();
 }
 await page.evaluate(()=>window.reply(["2026-12"]));
 if(onlyRefresh){
   await checkDisclosure(page,"#goldpassContent details[data-player]",".goldpass-controls button",()=>window.reply(["2026-12"]));
   await shot("cwl-disclosure");
   return;
 }
 await page.locator(".goldpass-controls button").click();
 await shot("cwl-refresh");
 await page.evaluate(()=>window.fail(Error("offline")));
 const bug=await page.evaluate(()=>{
   let result;
   window.open=(url,target)=>{result={url,target}};
   document.querySelector("#reportBugBtn").click();
   return new URL(result.url).searchParams.get("body").includes(navigator.userAgent);
 });
 assert.equal(bug,true);
}
(async()=>{
 const browser=await engine.launch();
 try{
   console.log(engine.name(),browser.version());
   for(const width of (process.env.WIDTHS||"390,1366,3440,320,360,430,768,1024,1100,1280,1440,1920,2560").split(",").map(Number))
     await evidence(browser,width,({320:"cyber",360:"cyberlight",430:"light",768:"dark",1366:praxis?"dark":"light"})[width]||"arena");
    if(!praxis && !before && path.basename(out)===engine.name()+"-after"){
     const gallery=['<!doctype html><html lang="de"><meta charset="utf-8"><title>CWL · '+engine.name()+'</title>',
       '<style>body{font:16px system-ui;background:#171c22;color:white;margin:3vw}section{display:flex;gap:2vw}figure{margin:0;width:46vw}img{max-width:100%}h2{border-left:4px solid #ffc352;padding-left:1em}figcaption{padding:10px 0}</style>',
       '<h1>CWL · '+engine.name()+'</h1><p>Synthetische Daten · Bilder zum Vergrößern anklicken</p>'];
     const regions={overview:"Ranked · Ligen und Vergleich",partial:"Ranked · fehlende Limits",players:"CW & CWL · Kopf und Filter",ranked:"Profil und Turnierzugriff",pause:"Übergang zwischen CW und Rückblick"};
     for(const file of fs.readdirSync(out).filter(f=>/^\d+-[a-z-]+\.png$/.test(f))){
       const label=file.slice(file.indexOf("-")+1,-4);
       gallery.push('<h2>'+file.split("-")[0]+' px · '+(regions[label]||label)+'</h2><section>');
       for(const which of ["before","after"]){
         const src=engine.name()+"-"+which+"/"+file;
         if(fs.existsSync(path.join(out,"..",src)))gallery.push('<figure><figcaption>'+(which==="before"?"Vorher":"Nachher")+'</figcaption><a href="'+src+'"><img loading="lazy" src="'+src+'" alt="'+label+'"></a></figure>');
       }
       gallery.push('</section>');
     }
     fs.writeFileSync(path.join(out,"..",engine.name()+".html"),gallery.join("\n"));
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
