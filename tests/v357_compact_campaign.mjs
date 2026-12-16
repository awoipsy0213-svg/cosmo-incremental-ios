import {compactCostLabel,compactOrbCost} from "../compact-campaign-ui-v357.mjs";
import assert from "node:assert/strict";
import * as G from "../game.mjs";
import {C,compactAdvance,unpack,fromLog,splitExistenceShards,formatShardAmount} from "../compact-campaign-v357.mjs";
import {A} from "../numbers.mjs";
import {SaveStore,KEYS,encode,decode} from "../save.mjs";
const NOW=Date.now();
const s=G.createState(NOW,"normal",true);
for(let i=0;i<8;i++)G.tap(s,NOW,()=>.99);
assert.equal(s.intro.complete,true);
assert.equal(A(G.tap(s,NOW,()=>.99).gain).cmp(1),0);
G.addOrbs(s,"1000000");
assert.equal(s.time.unlocked,true);
assert.equal(unpack(s).sourceUnlocked,true);
assert.ok(G.buyCompact(s,"moment","moment:0","MAX").ok);
assert.ok(G.buyCompact(s,"source","source:0","MAX").ok);
assert.ok(G.production(s).cmp(0)>0);
const before=unpack(s),totalBefore=A(s.totalOrbs);
G.advance(s,NOW+1000,{rng:()=>.99});
assert.ok(A(s.totalOrbs).cmp(totalBefore)>0);
assert.ok(s.time.elapsed>0);
assert.ok(G.converge(s).ok);
assert.equal(unpack(s).engravingUnlocked,true);
assert.equal(unpack(s).sourceUnlocked,true);
assert.equal(s.time.unlocked,true);
assert.equal(unpack(s).front,-1);
assert.equal(s.convergenceCount,1);
G.addOrbs(s,"1e200");
assert.ok(G.converge(s).ok);
for(let i=0;i<12;i++)if(i!==4)assert.ok(G.buyCompact(s,"engraving","engraving:"+i,"1").ok,"engraving "+i);
assert.ok(C.own(unpack(s),"bulk"));
G.addOrbs(s,"1e100");
const q=G.compactQuote(s,"moment","moment:0","MAX");
assert.ok(q.count>3000);
assert.ok(G.buyCompact(s,"moment","moment:0","MAX").ok);
assert.ok(G.configureCompact(s,"priority","cheap","source").ok);
assert.ok(G.configureCompact(s,"source",true).ok);
assert.ok(G.configureAutomationMaster(s,false).ok);
const c=unpack(s);
assert.equal(c.settings.master,false);
assert.equal(s.settings.automationEnabled,false);
const raw=encode(s,"compact");
assert.deepEqual(decode(raw,"normal",true).compactEconomy,s.compactEconomy);
assert.throws(()=>decode(raw,"normal",false));
const old=encode(G.createState(NOW,"normal"),"old"),lab=encode(G.createState(NOW,"lab"),"lab");
const data=new Map([[KEYS.normal,old],[KEYS.lab,lab]]);
const db={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
const store=new SaveStore(db,"normal","compact",{compact:true});
assert.ok(G.isCompact(store.load(NOW).state));
store.write(s,{snapshot:true});
assert.equal(db.getItem(KEYS.normal),old);
assert.equal(db.getItem(KEYS.lab),lab);
assert.ok(G.isCompact(store.load(NOW).state));
assert.throws(()=>decode(old,"normal",true));
const beforeOffline=JSON.stringify(s.compactEconomy),boost=s.boost.seconds,elapsed=s.time.elapsed;
G.advance(s,s.lastWall+60000,{offline:true});
assert.equal(JSON.stringify(s.compactEconomy),beforeOffline);
assert.equal(s.time.elapsed,elapsed);
assert.ok(s.boost.seconds>=boost);
const reset=store.reset(s,NOW+61000);
assert.ok(G.isCompact(reset));assert.equal(reset.intro.complete,false);
const restored=store.restoreProtectedBackup(0,NOW+62000);
assert.ok(G.isCompact(restored));assert.equal(restored.convergenceCount,2);
assert.equal(db.getItem(KEYS.normal),old);assert.equal(db.getItem(KEYS.lab),lab);
assert.throws(()=>new SaveStore(db,"normal","legacy").write(s));
console.log("v3.57 compact campaign: economy, stages, full MAX and independent saves");

const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-8,msg+" "+a+" vs "+b);
const econ=C.fresh();econ.sourceUnlocked=true;econ.engravingUnlocked=true;
const row=(kind,i,level,rank=i)=>({kind,i,rank,level,max:kind==="source"?C.CAP:C.LIM,ready:true});
close(C.unit(econ,row("source",0,0)),Math.log10(75),"source01 initial");
close(C.unit(econ,row("source",1,0)),Math.log10(15*10**5.3*1.1),"higher source initial");
close(C.unit(econ,row("moment",0,1))-C.unit(econ,row("moment",0,0)),Math.log10(1.052),"moment ratio");
close(C.unit(econ,row("engraving",0,1)),Math.log10(.001*(1+1/5)**3),"engraving ratio");
for(const rank of [0,1,29,30]){
 let prev=-Infinity;
 for(let l=0;l<10000;l++){const v=C.unit(econ,row("source",rank%30,l,rank));assert.ok(v>prev,"monotone "+rank+" "+l);prev=v;}
 for(const l of [0,24,99,442,999,5999,9990]){
  const c=row("source",rank%30,l,rank);
  let cost=C.Z;for(let i=0;i<10;i++)cost=C.add(cost,C.unit(econ,c,l+i));
  close(C.cost(econ,c,10),cost,"source prefix vs sequential");
  const a=C.sourceOutput(econ,rank,l),b=C.sourceOutput(econ,rank,l+10);
  assert.ok(b>a,"growth");
 }
}
for(const kind of ["moment","engraving"]){
 const c=row(kind,0,123);let v=C.Z;for(let i=0;i<100;i++)v=C.add(v,C.unit(econ,c,123+i));
 close(C.cost(econ,c,100),v,kind+" prefix");
}
const c0=row("source",0,442);const expected=C.sourceOutput(econ,0,442);
assert.ok(Math.abs(10**expected-331808)<3,"existing source output preserved");
const original=C.encode(econ),preview=C.effectPreview(econ,c0,10);
assert.ok(preview.current.endsWith("/s")&&preview.delta.startsWith("+"));assert.equal(C.encode(econ),original);
const cycle=C.fresh();cycle.sourceUnlocked=true;cycle.orbs=C.parse("1e500");
for(let rank=0;rank<30;rank++){const q=C.buy(cycle,"source:"+rank,"MAX");assert.equal(q.count,10000,"rank "+rank);}
assert.equal(C.buy(cycle,"source:30","1").count,1);assert.equal(cycle.sources[0].rank,30);
console.log("PASS pacing: monotone price, bulk cost, preserved production, preview purity, all 30 ranks and manual cycle");

{
 assert.equal(formatShardAmount("0.030"),"かけら30");
 assert.equal(formatShardAmount("0.125"),"かけら125");
 assert.equal(formatShardAmount("0.999"),"かけら999");
 assert.equal(formatShardAmount("1.000"),"存在1");
 assert.equal(formatShardAmount("1.025"),"存在1・かけら25");
 assert.equal(formatShardAmount("0.0009"),"かけら1未満");
 assert.equal(formatShardAmount("0.00101",{roundUp:true}),"かけら2");
 assert.equal(formatShardAmount("0.050",{roundUp:true}),"かけら50");
 assert.equal(formatShardAmount("1e1000",{full:true}).startsWith("存在"),true);
 const c=C.fresh();c.existence=C.parse(".98");c.lifetime=c.existence;
 c.runEarned=Math.log10(1e6*(1.2**30-1)/.2)+1e-9;
 assert.equal(C.convergenceQuote(c).steps,30);
 assert.ok(C.converge(c));
 assert.equal(formatShardAmount(fromLog(c.existence)),"存在1・かけら10");
 assert.equal(C.decode(C.encode(c)).existence,c.existence);
 const d=C.fresh();d.existence=C.parse(".0004");
 d.existence=C.add(d.existence,C.parse(".0007"));
 assert.equal(formatShardAmount(fromLog(d.existence)),"かけら1");
 assert.equal(C.decode(C.encode(d)).existence,d.existence);
 console.log("PASS shard split, conservative prices and saved fractional carry");
}

// DEC-016: conservative shard labels at sub-shard and scientific boundaries.
{
 for(const [value,normal,cost] of [
  ["0","かけら0","かけら0"],["0.0009","かけら1未満","かけら1"],
  ["0.9999999","かけら999","存在1"],["1.0258","存在1・かけら25","存在1・かけら26"],
  ["1000000.025","存在1,000,000・かけら25","存在1,000,000・かけら25"],
  ["1000001.025","存在約1.00e+6","存在約1.01e+6"],
  ["1999999.999","存在約1.99e+6","存在約2.00e+6"],
  ["1e12","存在1.00e+12","存在1.00e+12"]
 ]){assert.equal(formatShardAmount(value),normal,value);assert.equal(formatShardAmount(value,{roundUp:true}),cost,value);}
 for(const v of ["1000001.025","1999999.999","1e1000"]){assert.equal(splitExistenceShards(v).shards,null,v);}
 console.log("PASS v360 shard rounding, no misleading mixed scientific fragments");
}

 // Shared currency display preserves the canonical normalized Amount and quote.
 for(const [value,expected] of [["0","0"],["0.01","1"],["5","5"],["75","75"],["110","110"],["123.000000001","124"],["999999.9","1,000,000"],["1000000","1,000,000"],["1000000.1","101e+4"],["1100000","110e+4"],["9999999","100e+5"],["1e1000","100e+998"]]){
  assert.equal(compactOrbCost(value),expected,value);
 }
 assert.equal(compactOrbCost("1100000","exponent"),"110E+4");
 assert.equal(compactOrbCost("1100000","zeros"),"110×10^4");
 assert.equal(compactCostLabel("moment","5"),"オーブ5");
 assert.equal(compactCostLabel("source","75"),"オーブ75");
 assert.equal(compactCostLabel("engraving","0.05"),"かけら50");
 assert.equal(compactCostLabel("engraving","1.2341"),"存在1・かけら235");
 console.log("PASS v363 canonical price labels, integer orbs, conservative rounding and units");

// Retired upgrades preserve their save slots, with neither output nor purchase.
{
 const legacy=C.fresh();
 legacy.engravingUnlocked=true;
 legacy.moment[6]=20;
 legacy.engraving[4]=8;
 legacy.orbs=C.parse("1e6");
 const restored=C.decode(C.encode(legacy));
 assert.equal(restored.moment[6],20);
 assert.equal(restored.engraving[4],8);
 assert.equal(C.buy(restored,"moment:6","1").count,0);
 assert.equal(C.buy(restored,"engraving:4","1").count,0);
 C.tick(restored,1);
 assert.equal(restored.orbs,legacy.orbs);
 compactAdvance(restored,10,10);
 assert.equal(restored.orbs,legacy.orbs);
 restored.sourceUnlocked=true;
 restored.moment.fill(1);
 restored.moment[6]=0;
 restored.moment[7]=0;
 assert.ok(C.cards(restored,"moment").some(row=>row.i===7&&row.ready));
}

// Compare the DPS readout with both possible outcomes of the next real tap.
{
 const c=C.fresh();
 c.moment[2]=16;c.combo=19;c.lastManualAge=.5;c.moment[5]=1;c.taps=9;
 close(10**C.nextTapPreview(c),3.075,"combo and tenth tap");
 c.moment[3]=60;c.moment[4]=10;c.moment[7]=5;c.sourceUnlocked=true;
 c.front=0;c.sources[0]={rank:0,level:50};
 for(const age of [.5,1.2,1.21]){
  c.lastManualAge=age;
  const before=C.encode(c),preview=10**C.nextTapPreview(c);
  assert.equal(C.encode(c),before);
  const result=rng=>10**C.tap(C.decode(before),()=>rng).gain;
  close(preview,.325*result(0)+.675*result(.99),"critical expectation and linked production");
 }
 assert.equal(C.effect(c,{kind:"engraving",i:4,level:3}),"廃止");
 console.log("PASS v369 next tap expectation, combo timeout, reflection and linked income");
}

{
 const {compactPurchaseHint:hint,compactConvergenceHint:status}=await import("../compact-campaign-ui-v357.mjs");
 const c=C.fresh();
 assert.equal(hint(c)+status(c),"");
 c.engravingUnlocked=true;c.sourceUnlocked=true;c.convergenceCount=1;
 for(const i of C.engravingOrder)c.engraving[i]=1;
 Object.assign(c.settings,{source:true,moment:true,converge:true,condition:"earned",target:8});
 const before=C.encode(c);
 assert.match(hint(c),/刹那をオフ/);
 assert.match(status(c),/100万/);
 assert.equal(C.encode(c),before);
 c.settings.moment=false;assert.match(hint(c),/源に集中/);
 c.runEarned=6;assert.match(status(c),/指定の周回/);
 c.settings.condition="time";assert.match(status(c),/時間待ち/);
 c.autoAge=300;assert.equal(status(c),"条件達成");
 c.settings.master=false;assert.match(hint(c),/一時停止/);
 console.log("PASS v370 automation hints preserve settings and hidden upgrades");
}

{
 const c=C.fresh();
 for(let i=0;i<400;i++)C.earn(c,Math.log10(2500));
 assert.equal(c.sourceUnlocked,true);
 assert.equal(C.convergenceQuote(c).steps,1);
 const below=C.fresh();C.earn(below,Math.log10(999999.99999));
 assert.equal(below.sourceUnlocked,false);assert.equal(C.convergenceQuote(below).steps,0);
 close(10**C.sourceOutput(c,0,1),1,"first source");
 for(let l=2;l<=C.CAP;l++)assert.ok(C.sourceOutput(c,0,l)>C.sourceOutput(c,0,l-1),"first source Lv"+l);
 const price=C.unit(c,C.cards(c,"source")[0]);
 close(10**price,75,"unchanged initial price");
 assert.equal(C.buy(c,"source:0","1").count,1);
 close(10**C.production(c),1,"initial production");
 assert.deepEqual(C.decode(C.encode(c)),c);
 console.log("PASS v371 first source 10000 levels, exact threshold, save roundtrip");
}
for(const mode of ["1","MAX","grade","cheap","auto"]){
 const c=C.fresh();
 for(let i=0;i<5;i++)C.tap(c,()=>.9);
 assert.equal(C.quote(c,C.cards(c,"moment")[0],"1").count,1);
 if(mode==="auto"){
  c.engravingUnlocked=true;c.engraving[C.eid.momentAuto]=1;c.settings.moment=true;C.tick(c,1);
 }else if(["cheap","grade"].includes(mode))C.buyAll(c,"moment",mode);
 else C.buy(c,"moment:0",mode);
 assert.equal(c.moment[0],1);assert.equal(c.orbs,C.Z);
 const low=C.fresh();C.earn(low,Math.log10(4.99999999));
 assert.equal(C.buyAll(low,"moment").count,0);
 assert.equal(C.buy(low,"moment:0","1").count,0);
}

{
 const c=C.fresh();
 c.moment[1]=1;
 close(10**C.tap(c,()=>.8).gain,1.14,"interference Lv1");
 const row=C.cards(c,"moment").find(x=>x.i===1);
 assert.equal(C.effect(c,row),"×1.14");
 assert.equal(C.effectPreview(c,row,3).current,"×1.14");
 const {seriesCost}=await import("../numbers.mjs");
 for(const n of [1,2,3,10,100,1000,1e6,1e9,1e11]){
  const amount=seriesCost("1000000",1.2,0,n);
  c.runEarned=C.parse(amount.toString());
  assert.equal(C.convergenceQuote(c).steps,n,"convergence step "+n);
  c.runEarned-=Math.max(1e-11,4*Number.EPSILON*c.runEarned);
  assert.equal(C.convergenceQuote(c).steps,n-1);
 }
 c.runEarned=C.parse("2199999.9999");
 assert.equal(C.convergenceQuote(c).steps,1);
 console.log("PASS v372 interference and geometric reward thresholds");
}
