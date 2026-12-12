"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const css=read("cloud-app.html").match(/<style>([\s\S]*?)<\/style>/)?.[1];
assert.ok(css,"Cloud CSS must exist");

test("Large lists: viewport paint skipping, no fixed Gold gradient, mobile hit targets",{
 timeout:120000
},async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const width of [320,390,1366]){
   const page=await browser.newPage({viewport:{width,height:840}});
   try{
    await page.setContent('<!doctype html><html lang="de" data-theme="arena"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body class="cloud-mode"><main id="view-members" class="view active"><div id="memberList"></div></main><section id="view-stats"><div id="sx-players"></div></section></body></html>');
    const layout=await page.evaluate(()=>{
     const root=document.getElementById("memberList"),rows=document.getElementById("sx-players");
     root.innerHTML=Array.from({length:100},(_,i)=>'<div class="member"><div class="member-top"><div class="name-wrap"><b class="member-name-label">Spieler mit langem Namen '+i+'</b><button class="member-name-edit">✎</button></div></div><div class="member-snapshot"><span class="member-brief">RH18 · 3★</span><div class="member-snapshot-actions"><div class="member-order"><button class="order-btn">↑</button><button class="order-btn">↓</button></div><button class="member-note-btn">Notiz</button><button class="member-edit-toggle">Bearbeiten</button></div></div></div>').join("");
     rows.innerHTML=Array.from({length:100},(_,i)=>'<div class="sxRow"><span>Spieler '+i+'</span><span>80 %</span><span>20</span><span>0</span></div>').join("");
     const member=root.querySelector(".member");
     const note=member.querySelector(".member-note-btn"),order=member.querySelector(".order-btn"),
      edit=member.querySelector(".member-edit-toggle"),pencil=member.querySelector(".member-name-edit");
     const collapsedPaint=getComputedStyle(member).contentVisibility;
     const collapsedTools=[note,pencil].every(n=>n.getClientRects().length===0);
     member.classList.add("member-expanded");
     const metrics={
      memberPaint:collapsedPaint,collapsedTools,
      rowPaint:getComputedStyle(rows.firstElementChild).contentVisibility,
      memberShadow:getComputedStyle(member).boxShadow,
      backgroundAttachment:getComputedStyle(document.body).backgroundAttachment,
      touch:[note,order,edit,pencil].map(el=>Math.min(el.getBoundingClientRect().width,el.getBoundingClientRect().height))
     };
     window.scrollTo(0,1300);
     return {...metrics,scrollWidth:document.documentElement.scrollWidth,
       viewport:innerWidth,scrollY:window.scrollY};
    });
    assert.equal(layout.memberPaint,"auto");assert.equal(layout.collapsedTools,true,"secondary editing tools belong to expanded details");
    assert.equal(layout.rowPaint,"visible"); // Statistics mount only a page at a time.
    assert.equal(layout.memberShadow,"none");
    assert.ok(layout.backgroundAttachment.split(",").every(value=>value.trim()==="scroll"),
     "every layered Arena gradient must scroll without a fixed background");
    assert.ok(layout.scrollWidth<=width+2,"no overflow at "+width+": "+JSON.stringify(layout));
    assert.ok(layout.scrollY>300,"long lists must remain scrollable at "+width);
    if(width<700)assert.ok(layout.touch.every(n=>n>=41),JSON.stringify(layout.touch));
   }finally{await page.close()}
  }
 }finally{await browser.close()}
});
