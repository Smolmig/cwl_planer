"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-grind-donation-evidence.mjs");
const s={clanId:"one",clanTag:"#2PYL",playerTag:"#G9QL"},h=3600000,base=Date.parse("2026-12-10T00:00:00Z");
const obs=(hour,count,present=true)=>({...s,observedAt:base+hour*h,count,present});
test("mid-month baseline zero; observed rejoin and season zero preserve 800+400+1800",async()=>{
 const {donationIntervals,donationWindow}=await load();
 const rows=[obs(0,4500),obs(1,5300),obs(2,null,false),obs(3,0),obs(4,400),obs(5,0),obs(6,1800)];
 const e=donationIntervals(s,rows);
 assert.deepEqual(e.events.map(x=>x.delta),[800,400,1800]);
 assert.deepEqual(donationWindow(s,e.events,{start:base,end:base+7*h}),{value:3000,coverage:"lower_bound",ambiguous:0});
 assert.deepEqual(donationIntervals(s,[...rows,rows[1],rows[3]].reverse()),e);
});
test("positive rejoin baseline, unknown counter, long gaps, corrections never manufacture credit",async()=>{
 const {donationIntervals}=await load();
 const e=donationIntervals(s,[obs(0,900),obs(1,1000),obs(2,null,false),obs(3,700),obs(4,800),obs(8,1500),obs(9,null),obs(10,2000),obs(11,1800),obs(12,1900)]);
 assert.deepEqual(e.events.map(x=>x.delta),[100,100,100]);
 assert.ok(e.issues.some(x=>x.reason==="observation_gap"));
 assert.ok(e.issues.some(x=>x.reason==="counter_reset_or_correction"));
});
test("no carry-over before start or after end; legacy conservative producer bound",async()=>{
 const {donationIntervals,donationWindow,legacyDonationInterval}=await load();
 const e=donationIntervals(s,[obs(0,200),obs(1,300),obs(2,500),obs(3,700),obs(4,900)]);
 assert.deepEqual(donationWindow(s,e.events,{start:base+.5*h,end:base+3.5*h}),{value:400,coverage:"lower_bound",ambiguous:2});
 const legacy=legacyDonationInterval(s,{observedAt:base+2*h,positiveDelta:50});
 assert.equal(donationWindow(s,[legacy],{start:base,end:base+6*h}).value,0);
 assert.equal(donationWindow(s,[legacy],{start:base-h,end:base+6*h}).value,50);
});
test("different clan and player, contradictory duplicate or overlapping events fail closed",async()=>{
 const {donationIntervals,donationWindow}=await load();
 assert.throws(()=>donationIntervals(s,[{...obs(1,1),clanId:"other"}]),/foreign_scope/);
 const r=donationIntervals(s,[obs(0,20),obs(1,30),obs(1,40),obs(2,50),obs(3,60)]);
 assert.deepEqual(r.events.map(x=>x.delta),[10]);
 const e=r.events[0],period={start:base,end:base+4*h};
 assert.equal(donationWindow(s,[e,e],period).value,10);
 assert.throws(()=>donationWindow(s,[e,{...e,delta:20}],period),/conflicting_event/);
 assert.throws(()=>donationWindow(s,[e,{...e,from:e.from+h/2,to:e.to+h/2}],period),/overlapping_event/);
});
test("start/end instants are UTC inputs, including actual 23h and 25h Vienna days",async()=>{
 const {donationWindow}=await load();
 for(const [a,b] of [["2026-03-28T23:00:00Z","2026-03-29T22:00:00Z"],["2026-10-24T22:00:00Z","2026-10-25T23:00:00Z"]]){
  const start=Date.parse(a),end=Date.parse(b);
  const event={...s,from:start,to:start+h,delta:100},edge={...s,from:end-h,to:end,delta:200};
  assert.deepEqual(donationWindow(s,[event,edge],{start,end}),{value:100,coverage:"lower_bound",ambiguous:1});
 }
});

test("legacy upper-width envelopes overlap without implying duplicate donation increments",async()=>{
 const {legacyDonationInterval,donationWindow}=await load();
 const a=legacyDonationInterval(s,{observedAt:base+4*h,positiveDelta:100}),b=legacyDonationInterval(s,{observedAt:base+5*h,positiveDelta:200});
 assert.equal(donationWindow(s,[a,b],{start:base,end:base+8*h}).value,300);
 const exact={...s,from:base+3*h,to:base+4*h,delta:100};
 assert.equal(donationWindow(s,[a,exact],{start:base+2*h,end:base+8*h}).value,100);
 assert.equal(donationWindow(s,[exact,a],{start:base+2*h,end:base+8*h}).value,100);
});
