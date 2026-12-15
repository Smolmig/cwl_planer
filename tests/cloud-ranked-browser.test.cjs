"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium,webkit}=require("playwright");

const root=path.resolve(__dirname,"..");
const types={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css"};
const syntheticSide={count:22,limit:24,complete:true,hasLog:true,trophies:263,totalTrophies:285,
  averageTrophies:263/22,averageDestruction:84,destructionSamples:22,averageStars:2.1,starSamples:22,
  tripleRate:3/22,triples:3,tripleSamples:22,trophySamples:22,creditTrophies:22,unloggedCredit:22,unloggedCreditSlots:2};
const summary={seasonId:"1796014800",groupTag:"#Q9QL",source:"leaguegroup",phase:"finished",name:"Beispiel mit längerem Spielernamen",
  tierName:"Legend League III",tierId:105000034,mode:"legend_modified",placement:29,totalTrophies:1014,townHallLevel:18,
  attack:{...syntheticSide,count:24,trophies:729,averageTrophies:729/24,tripleRate:8/24,triples:8,tripleSamples:24},
  defense:syntheticSide};
const row={player_tag:"#8PYL",summary,active:false};
const history={...row,summary:{...summary,seasonId:"1795410000",groupTag:"",source:"history",name:summary.name,
  attack:{count:24,limit:24},defense:{count:23,limit:24},totalTrophies:1167}};
const roster=[row,...["Beispiel Zwei","Beispiel Drei","Beispiel Vier","Beispiel Fünf"].map((name,i)=>({
  ...row,player_tag:"#22"+i,summary:{...summary,name,totalTrophies:998-i*17,townHallLevel:19}
}))];

const engine=process.env.CWL_RANKED_BROWSER==="webkit" ? webkit : chromium;
test("Ranked loads lazily, fits phone and Ultrawide, shows credits and keeps clan reads scoped",{
  timeout:90000
},async()=>{
  const server=http.createServer((req,res)=>{
    const file=new URL(req.url,"http://127.0.0.1").pathname.slice(1);
    const type=types[path.extname(file)];
    if (file==="cloud-sync.mjs") {res.writeHead(200,{"Content-Type":"text/javascript"}).end("export {};");return;}
    if (!type || !/^[a-z0-9-]+\.[a-z]+$/.test(file) || !fs.existsSync(path.join(root,file))) {
      res.writeHead(404).end();return;
    }
    res.writeHead(200,{"Content-Type":type}).end(fs.readFileSync(path.join(root,file)));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser=await engine.launch();
    const cases=[[320,850,"dark"],[390,844,"arena"],[430,932,"light"],[768,930,"dark"],[1366,1000,"dark"],[3440,1250,"arena"]];
    for (const [width,height,theme] of cases) {
      const page=await browser.newPage({viewport:{width,height}});
      const errors=[];page.on("pageerror",error=>errors.push(error.message));
      await page.goto("http://127.0.0.1:"+server.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
      await page.evaluate(async ({roster,row,history,theme})=>{
        document.documentElement.dataset.theme=theme;
        document.body.classList.add("cloud-mode");
        document.querySelectorAll(".view.active").forEach(el=>el.classList.remove("active"));
        document.querySelector("#view-stats").classList.add("active");
        document.querySelector("#statsNav").hidden=false;
        document.querySelector('[data-view="plan"].active')?.classList.remove("active");
        document.querySelector("#statsNav").classList.add("active");
        const {createCloudStats}=await import("./cwl-stats.mjs");
        window.rankedCalls=[];
        let clan="ranked-UAT";
        window.switchTestClan=()=>{clan="ranked-foreign";window.testStats.reset();};
        const sb={from(){return {select(){return this},eq(){return this},order(){return this},
          limit(){return Promise.resolve({data:[],error:null})},range(){return Promise.resolve({data:[],error:null})}};},
          async rpc(name,args){
            window.rankedCalls.push([name,args]);
            const selectedHistory=name==="cwl_ranked_overview" && args.p_season===history.summary.seasonId;
            if(window.delaySeason && selectedHistory)await new Promise(resolve=>window.finishSeason=resolve);
            if(window.wrongDetail && name==="cwl_ranked_player")return {data:{history:[history],detail:history}};
            if(window.failDetail && name==="cwl_ranked_player")throw Error("offline");
            if(window.staleSeason && selectedHistory)return {data:{rows:roster}};
            if(selectedHistory)
              return {data:{rows:[history],seasons:[row.summary.seasonId,history.summary.seasonId]}};
            if (args.p_clan==="ranked-foreign") return {data:{rows:[],seasons:[],sync:{}}};
            if (name==="cwl_ranked_overview") return {data:{rows:roster,seasons:[row.summary.seasonId,history.summary.seasonId],
              sync:{last_success_at:new Date().toISOString(),errors:0}}};
            const historic=args.p_group==="";
            const attack = [15,28,26,26,28,40,32,40,30,40,15,40,40,31,40,28,21,24,29,40,21,32,40,23];
            const defense = [13,9,18,11,11,12,14,0,13,20,12,9,0,12,21,13,17,13,15,0,16,14];
            const log=(scores,key)=>scores.map((trophies,i)=>({
              kind:"battle",opponent:"Testgegner "+key+(i ? " "+i : ""),
              stars:trophies===(key==="A"?40:0)?3:2,destruction:trophies===(key==="A"?40:0)?100:80,
              trophies,at:"2026-11-30T12:15:00Z"
            }));
            return {data:{history:[row,history],detail:historic ? {...history,attack_rows:null,defense_rows:null} : {...row,
              attack_rows:log(attack,"A"),defense_rows:log(defense,"B")}}};

          }};
        window.testStats=createCloudStats({sb,context:()=>({active:true,clanId:clan,role:"viewer",memberTags:[]}),
          notify:()=>{},confirmAction:async()=>false});
        await window.testStats.load();
      },{roster,row,history,theme});
      await page.waitForFunction(()=>window.rankedCalls.length>=2);
      assert.deepEqual(await page.evaluate(()=>window.rankedCalls.map(([name,args])=>[name,args.p_season])),
        [["cwl_ranked_overview",null],["cwl_ranked_overview",summary.seasonId]]);
      await page.locator('[data-stats-section="ranked"]').click();
      await page.getByText("5 Spieler in der Auswahl").waitFor();
      await page.locator('[data-ranked-filter="search"]').fill("Drei");
      assert.equal(await page.locator(".ranked-leaderboard li").count(),1);
      await page.locator('[data-ranked-filter="search"]').fill("");
      await page.locator('[data-stats-section="overview"]').click();
      await page.locator('[data-stats-section="ranked"]').click();
      assert.equal(await page.evaluate(()=>window.rankedCalls.length),2);
      assert.equal(await page.locator(".ranked-leaderboard li").count(),5);
      if(width===390){
        const season=page.locator('[data-ranked-filter="season"]');
        await season.selectOption(history.summary.seasonId);
        await page.locator(".ranked-list-status").getByText(/1 Spieler/).waitFor();
        await page.locator('[data-ranked-filter="search"]').fill("Beispiel");
        await page.emulateMedia({reducedMotion:"reduce"});
        await page.evaluate(()=>{window.delaySeason=window.staleSeason=true;document.querySelector("#statsRefresh").click()});
        await page.waitForFunction(()=>window.finishSeason && document.querySelector("#statsReadStatus").dataset.state==="loading");
        await page.waitForTimeout(100);
        assert.equal(await page.locator("#statsReadStatus").getAttribute("data-state"),"loading");
        assert.equal(await page.locator("#statsReadStatus").evaluate(e=>getComputedStyle(e,"::before").animationName),"none");
        await page.emulateMedia({reducedMotion:"no-preference"});
        assert.equal(await page.locator("#statsReadStatus").evaluate(e=>getComputedStyle(e,"::before").animationName),"stats-read-spin");
        await page.evaluate(()=>{window.delaySeason=window.staleSeason=false;window.finishSeason()});
        await page.locator('#statsReadStatus[data-state=status]').waitFor();
        await page.evaluate(()=>{window.staleSeason=true;document.querySelector("#statsRefresh").click()});
        await page.locator('#statsReadStatus[data-state=error]').waitFor();
        assert.equal(await season.inputValue(),history.summary.seasonId);
        assert.equal(await page.locator('[data-ranked-filter="search"]').inputValue(),"Beispiel");
        assert.equal(await page.locator(".ranked-leaderboard li").count(),1);
        await page.evaluate(()=>window.staleSeason=false);
        await season.selectOption("");
        await page.locator('[data-ranked-filter="search"]').fill("");
      }
      if (width>=3000) assert.ok((await page.locator("#statsRanked").boundingBox()).width<=1440);
      const out=process.env.CWL_RANKED_SCREENSHOTS;
      if (out && (width===390||width===3440)) {
        fs.mkdirSync(out,{recursive:true});
        if(width===390) await page.locator("#statsRanked").evaluate(section=>section.scrollIntoView({block:"start"}));
        await page.screenshot({path:path.join(out,"ranked-"+engine.name()+"-"+width+"-rangliste.png")});
      }
      assert.equal(await page.locator(".ranked-leaderboard button button").count(),0);
      if(width===390){
        for(const mode of ["attack","defense","all"]){
          await page.locator('[data-ranked-action=mode][data-value='+mode+']').click();
          const direct=page.locator('[data-ranked-action=tournament]').first();
          await direct.focus();
          await direct.press(mode==="attack"?"Enter":"Space");
          await page.locator(".ranked-detail").waitFor();
          assert.equal(await page.locator("#sx-profile").isVisible(),false);
          await page.locator('[data-ranked-action=back]').click();
          assert.equal(await direct.evaluate(b=>b===document.activeElement),true);
          assert.equal(await page.locator(".ranked-leaderboard").getAttribute("data-mode"),mode);
        }
      }
      const reads=await page.evaluate(()=>window.rankedCalls.length);
      await page.getByRole("button",{name:/Profil von Beispiel mit längerem Spielernamen/}).click();
      assert.equal(await page.evaluate(()=>window.rankedCalls.length),reads);
      await page.locator("#sx-profile [data-action=ranked]").click();
      await page.locator(".ranked-headline-metrics").getByText(/^1[.\s]?014$/).waitFor();
      await page.locator('[data-ranked-action="detail"][data-value="log"]').click();
      const tiles=page.getByRole("button",{name:"Kacheln",exact:true});
      assert.equal(await tiles.evaluate(button=>button.scrollWidth<=button.clientWidth),true);
      const columns=page.locator(".ranked-fight-side");
      await columns.first().getByText("Testgegner A",{exact:true}).waitFor();
      const switchSide=page.locator('[data-ranked-action="side"][data-value="defense"]');
      if(await switchSide.isVisible()) {
        await switchSide.click();
        assert.ok(await page.locator(".ranked-log-controls button").evaluateAll(nodes=>
          nodes.every(node=>node.scrollWidth<=node.clientWidth)));
      }
      else assert.ok(await columns.nth(1).isVisible());
      await page.getByText("Automatische Gutschrift bei 2 offenen Defense-Slots").waitFor();
      assert.equal(await page.locator('[data-tone="received"]').count(),3);
      assert.equal(await page.locator('[data-tone="triple"]').count(),8);
      await page.locator('[data-ranked-action="layout"][data-value="list"]').click();
      assert.equal(await page.locator('.ranked-fights[data-layout="list"]').count(),2);
      if(width===390){
        await page.evaluate(()=>{window.failDetail=true;document.querySelector("#statsRefresh").click()});
        await page.locator('#statsReadStatus[data-state=error]').waitFor();
        assert.equal(await page.locator('.ranked-fights[data-layout="list"]').count(),2);
        assert.match(await page.locator(".ranked-detail-status").innerText(),/nicht geladen/);
        await page.evaluate(()=>{window.failDetail=false;window.wrongDetail=true;document.querySelector("#statsRefresh").click()});
        await page.locator('#statsReadStatus[data-state=error]').waitFor();
        assert.equal(await page.locator('.ranked-fights[data-layout="list"]').count(),2);
        await page.evaluate(()=>{window.wrongDetail=false;document.querySelector("#statsRefresh").click()});
        await page.locator('#statsReadStatus[data-state=status]').waitFor();
        assert.equal(await page.locator('.ranked-fights[data-layout="list"]').count(),2);
      }
      if (out && (width===390||width===3440)) await page.screenshot({path:path.join(out,"ranked-"+engine.name()+"-"+width+"-kampflog.png")});
      await page.locator('[data-ranked-action="detail"][data-value="history"]').click();
      await page.getByRole("button",{name:/Historischer Import/}).click();
      await page.getByText("Kampflog nicht verfügbar",{exact:false}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,width+"px overflow");
      await page.evaluate(()=>window.switchTestClan());
      await page.getByText(/noch keine Ranked-Turniere erfasst/).waitFor();
      assert.equal(await page.locator(".ranked-leaderboard li").count(),0);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
