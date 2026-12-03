"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const app=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8")
 .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")
 .replace(/<link\b[^>]*>/gi,"");
const live=fs.readFileSync(path.join(root,"cwl-live.mjs"),"utf8");
const core=fs.readFileSync(path.join(root,"cwl-live-core.mjs"),"utf8");
const medal=fs.readFileSync(path.join(root,"cwl-medal-goals.mjs"),"utf8");
const pause=fs.readFileSync(path.join(root,"cwl-verified-pause.mjs"),"utf8");
const lifecycle=fs.readFileSync(path.join(root,"cwl-season-lifecycle.mjs"),"utf8");
const seasonView=fs.readFileSync(path.join(root,"cwl-season-view.mjs"),"utf8");
const seasonCore=fs.readFileSync(path.join(root,"cwl-season-core.mjs"),"utf8");
const groupCore=fs.readFileSync(path.join(root,"cwl-group-core.mjs"),"utf8");
function serve(){
 return http.createServer((req,res)=>{
  const u=(req.url||"").split("?")[0];
  const type=u.endsWith(".mjs")?"text/javascript":"text/html";
  res.writeHead(u==="/test.html"||u==="/cwl-live.mjs"||u==="/cwl-live-core.mjs"||u==="/cwl-medal-goals.mjs"||u==="/cwl-verified-pause.mjs"||u==="/cwl-season-lifecycle.mjs"||u==="/cwl-season-view.mjs"||u==="/cwl-season-core.mjs"||u==="/cwl-group-core.mjs"?200:404,
   {"content-type":type+"; charset=utf-8"});
  res.end(u==="/test.html"?app:u==="/cwl-live.mjs"?live:u==="/cwl-live-core.mjs"?core:u==="/cwl-medal-goals.mjs"?medal:u==="/cwl-verified-pause.mjs"?pause:u==="/cwl-season-lifecycle.mjs"?lifecycle:u==="/cwl-season-view.mjs"?seasonView:u==="/cwl-season-core.mjs"?seasonCore:u==="/cwl-group-core.mjs"?groupCore:"");
 });
}
test("Chromium: real CWL phase workspaces, read-only preparation swaps and refresh preserve task",{timeout:240000},async()=>{
 const server=serve();await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 let browser;
 try{
  browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  for(const [width,theme] of [[320,"dark"],[390,"dark"],[768,"light"],[1024,"arena"],[1100,"arena"],[1280,"arena"],[1366,"arena"],[1920,"light"],[3440,"arena"]]){
   const page=await browser.newPage({viewport:{width,height:900}});
   try{
    await page.goto("http://127.0.0.1:"+server.address().port+"/test.html",{waitUntil:"domcontentloaded"});
    await page.evaluate(async theme=>{
     document.documentElement.dataset.theme=theme;
     document.body.classList.add("cloud-mode");
     // Use the real .view.active display rules, including the desktop grid.
     document.getElementById("view-plan").classList.add("active");
     document.getElementById("planDays").innerHTML=
      '<div id="day-card-0" class="card day-card"><div class="day-head">Tag 1</div></div>';
     const alphabet="0289PYLQGRJCUV",tag=i=>"#2P"+alphabet[Math.floor(i/alphabet.length)]+alphabet[i%alphabet.length];
     const members=Array.from({length:17},(_,i)=>({id:"m"+i,name:"Clan Spieler "+(i+1),
      playerTag:tag(i),townHall:19,participating:true,statuses:Array(7).fill("auto")}));
     const own=members.slice(0,15).map(m=>({tag:m.playerTag,name:m.name,townHallLevel:m.townHall}));
     const opponent=members.slice(0,15).map((m,i)=>({tag:tag(i+30),name:"Gegner "+(i+1),townHallLevel:20-i%4}));
     const season=new Date().toISOString().slice(0,7);
     const round={day:1,available:true,warTag:"#2PYR",state:"preparation",teamSize:15,
      clan:{tag:"#2PYG",name:"United Fighters",members:own},
      opponent:{tag:"#2PYJ",name:"Gegnerclan",members:opponent}};
     const profile={id:"fixture",config:{slots:15,days:1},members,archivedMembers:[],
      cwlLive:{season,clanTag:"#2PYG",rounds:[round]}};
     const dayPlan={day:1,locked:false,warnings:[],
      lineup:[...members.slice(0,13),...members.slice(15)].map(m=>m.id)};
     document.getElementById("planDays").innerHTML=
      '<div id="day-card-0" class="card day-card"><div class="day-head">Tag 1</div>'+
      '<button type="button" class="mobile-lineup-toggle">Aufstellung aufklappen</button>'+
      '<div class="lineup">'+dayPlan.lineup.map(id=>{
       const m=members.find(member=>member.id===id);
       return '<div class="player-chip" data-player-tag="'+m.playerTag+'">'+m.name+'</div>';
      }).join("")+'</div><div class="day-actions"><button class="btn lock-day">Manuell bestätigen</button></div></div>';
     const {createCwlLive}=await import("/cwl-live.mjs");
     window.__round=round;window.__profile=profile;window.__ctx={active:true,hasClanTag:true,clanId:"fixture",role:"viewer",profile};
     window.__reviewLive=createCwlLive({
      sb:{functions:{invoke:async()=>({data:{ok:true,active:true,season,clanTag:"#2PYG",rounds:[window.__round]}})}},
      context:()=>window.__ctx,
      storage:{getPlannedLineups:()=>[dayPlan],getPlanningState:()=>({ok:true}),
       createPlanPlayerChip:member=>{
        const el=document.createElement("div");el.className="player-chip";
        el.dataset.playerTag=member.playerTag;
        el.innerHTML="<b>"+member.name+"</b><span class='player-meta'>RH19 · CWL aktuell: 100 % 3★ · 2 gespielt</span>";
        return el;
       },
       getProfile:()=>profile,rerender:()=>{throw Error("Read-only preview mutated a plan")}},
      notify:()=>{throw Error("Unexpected Cloud write")}
     });
     window.__reviewLive.render();
     if(!document.querySelector(".cwl-prep-review")?.textContent.includes("nicht aktuell"))
       throw Error("Stored CWL data must never produce authoritative swap advice");
     await window.__reviewLive.refresh();
    },theme);
    await page.locator(".cwl-prep-review").waitFor();
    assert.match(await page.locator(".cwl-prep-review").textContent(),/2 raus, 2 rein/);
    assert.equal(await page.locator(".lineup .cwl-plan-candidate-hidden").count(),2);
    assert.equal(await page.locator(".lineup .cwl-plan-chip-enter:visible").count(),0);
    assert.equal(await page.locator(".lineup .cwl-plan-actual-exit").count(),2);
    assert.equal(await page.locator(".mobile-lineup-toggle").count(),1,
      "the original planned lineup toggle must not disappear");
    const dimensions=await page.evaluate(()=>{
     const card=document.getElementById("day-card-0");
     card.classList.add("mobile-lineup-expanded");
     const lineup=card.querySelector(".lineup");
     return {overflow:document.documentElement.scrollWidth-innerWidth,
      box:lineup.getBoundingClientRect().width,
      count:lineup.querySelectorAll(".player-chip:not(.cwl-plan-candidate-hidden)").length,
      exitVisible:lineup.querySelectorAll(".cwl-plan-actual-exit").length};
    });
    assert.equal(dimensions.overflow,0,"no horizontal overflow on "+width);
    assert.equal(dimensions.count,15,"the entire current roster with marked outgoing players is visible");
    assert.equal(dimensions.exitVisible,2);
    assert.match(await page.locator(".cwl-plan-actual-exit .player-meta").first().textContent(),
      /CWL aktuell/,"outgoing players keep the same metadata as ordinary player cards");
    const heightBefore=await page.locator(".lineup").evaluate(n=>n.getBoundingClientRect().height);
    await page.locator(".cwl-plan-actual-exit").first().click();
    await page.locator(".cwl-swap-popover").waitFor();
    const heightAfter=await page.locator(".lineup").evaluate(n=>n.getBoundingClientRect().height);
    assert.ok(Math.abs(heightAfter-heightBefore)<1,
      "opening a candidate never shifts or enlarges the original player grid");
    assert.equal(await page.locator(".cwl-swap-popover .cwl-plan-incoming").count(),2);
    assert.match(await page.locator(".cwl-swap-popover .cwl-plan-incoming .player-meta").first().textContent(),
      /CWL aktuell/,"candidate popover shows the complete green player card");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,
      "floating candidate list stays inside the screen on "+width);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".cwl-swap-popover").count(),0,"Escape dismisses the overlay");
    const card=page.locator("#day-card-0");
    assert.equal(await card.locator(".mobile-lineup-toggle").isVisible(),false);
    assert.equal(await card.getAttribute("data-cwl-completion-blocked"),"true");
    assert.equal(await card.locator(".lock-day").isVisible(),false);
    assert.equal(await card.locator("[data-attack-view]").count(),3);
    assert.equal(await card.locator(".lineup .player-chip:visible").count(),15);
    assert.equal(await card.locator(".lineup .cwl-plan-actual-exit:visible").count(),2);
    assert.equal(await card.locator(".lineup .cwl-plan-chip-enter:visible").count(),0);
    await page.evaluate(()=>{document.getElementById("planCwlSeasonEntry").hidden=false;document.getElementById("planReviewPanel").hidden=false;document.getElementById("planCwlSeasonEntry").insertAdjacentHTML("afterend",'<details id="planStrategicPilot"><summary>Modus</summary><div>Konfiguration</div></details>');window.__reviewLive.render()});
    assert.equal(await page.locator("#planCwlSeasonEntry").isVisible(),true);
    await page.locator('#livePlanWorkspaceNav [data-live-plan-view="settings"]').click();
    assert.equal(await card.isVisible(),false);
    assert.equal(await page.locator("#planCwlSeasonEntry").isVisible(),false);
    assert.equal(await page.locator("#view-plan #planReviewPanel").count(),0);
    assert.equal(await page.locator("#membersReviewManageHost #planReviewPanel").count(),1);
    assert.equal(await page.locator("#planReviewPanel").isVisible(),false);
    assert.equal(await page.locator("#planStrategicPilot>summary").isVisible(),false);
    const available=await page.locator("main.content").evaluate(n=>{const s=getComputedStyle(n);return n.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)});
    if(available>=700){const a=await page.locator("#planOverview").boundingBox(),b=await page.locator("#planStrategicPilot").boundingBox();assert.ok(b.x>a.x&&Math.abs(a.y-b.y)<2,"compact overview and planning columns when sufficient content width")}
    await page.evaluate(()=>window.__reviewLive.render());
    assert.equal(await card.isVisible(),false,"refresh must preserve settings view");
    await page.locator('#livePlanWorkspaceNav [data-live-plan-view="days"]').click();
    assert.equal(await card.isVisible(),true);
    assert.equal(await page.locator("#cwlPrepDayBtn").isVisible(),true);
    assert.equal(await page.locator("#cwlCurrentDayBtn").isVisible(),false);
    await card.locator('[data-attack-view="enemy"]').click();
    assert.equal(await card.locator(".cwl-opponent-details .cwl-roster-member:visible").count(),15);
    assert.equal(await card.locator(".lineup").isVisible(),false);
    await page.evaluate(()=>window.__reviewLive.render());
    assert.equal(await card.locator('[data-attack-view="enemy"]').getAttribute("aria-pressed"),"true");
    assert.equal(await card.locator(".cwl-opponent-details .cwl-roster-member:visible").count(),15);
    await page.evaluate(async()=>{
      window.__round={...window.__round,state:"inWar",clan:{...window.__round.clan,stars:0,members:window.__round.clan.members.map((m,i)=>({...m,attacks:i===0?[{attackerTag:m.tag,defenderTag:window.__round.opponent.members[0].tag,stars:0,destructionPercentage:12,order:1}]:[]}))}};
      await window.__reviewLive.refresh();
    });
    assert.equal(await card.locator('[data-attack-view="open"]').getAttribute("aria-pressed"),"true");
    assert.equal(await card.locator(".cwl-live-team-own .cwl-live-attack:visible").count(),14,"a zero-star attack is not open");
    assert.equal(await page.locator("#cwlPrepDayBtn").isVisible(),false);
    assert.equal(await page.locator("#cwlCurrentDayBtn").isVisible(),true);
    await card.locator('[data-attack-view="own"]').click();
    assert.equal(await card.locator(".cwl-live-team-own .cwl-live-attack:visible").count(),15);
    await page.evaluate(()=>window.__reviewLive.render());
    assert.equal(await card.locator('[data-attack-view="own"]').getAttribute("aria-pressed"),"true");
    await page.evaluate(async()=>{
      window.__round={...window.__round,state:"warEnded"};
      await window.__reviewLive.refresh();
    });
    assert.equal(await card.locator('[data-attack-view="open"]').count(),0);
    assert.equal(await card.getAttribute("data-cwl-completion-blocked"),null);
    assert.equal(await card.locator('[data-attack-view="own"]').getAttribute("aria-pressed"),"true");
    assert.equal(await page.locator("#cwlCurrentDayBtn").isVisible(),false);
    assert.equal(await card.locator(".cwl-live-team-own .cwl-live-attack:visible").count(),15);
    await page.evaluate(()=>{window.__ctx.active=false;window.__reviewLive.render()});
    assert.equal(await card.locator(".cwl-live-day").count(),0);
    assert.equal(await card.getAttribute("data-attack-workspace"),null);
    assert.equal(await page.locator("#cwlPrepDayBtn").isVisible(),false);
   }finally{await page.close()}
  }
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
});
