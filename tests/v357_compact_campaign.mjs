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
G.addOrbs(s,"1e120");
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
close(C.unit(econ,row("source",1,0)),Math.log10(225*10**5.3*1.1),"higher source initial");
close(C.unit(econ,row("moment",0,1))-C.unit(econ,row("moment",0,0)),Math.log10(4*1.45),"first repeat purchase");
for(const kind of ["moment","source"]){
 const c=row(kind,0,0);
 for(let start=0;start<=5;start++){
  c.level=start;
  let sum=C.Z;
  for(let n=1;n<=15;n++){
   sum=C.add(sum,C.unit(econ,c,start+n-1));
   close(C.cost(econ,c,n),sum,"entry curve vs sequential");
  }
 }
}
close(C.unit(econ,row("moment",0,4)),Math.log10(5*15*1.45**4),"entry multiplier at purchase 5");
close(C.unit(econ,row("engraving",0,1)),Math.log10(.001*(1+1/4)**4),"engraving ratio");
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
assert.ok(10**expected>2*15*331808/(1+.25*441/691),"existing output improved");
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
 assert.match(hint(c),/残りで刹那/);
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
 close(10**C.sourceOutput(c,0,1),30,"first source");
 for(let l=2;l<=C.CAP;l++)assert.ok(C.sourceOutput(c,0,l)>C.sourceOutput(c,0,l-1),"first source Lv"+l);
 const price=C.unit(c,C.cards(c,"source")[0]);
 close(10**price,75,"unchanged initial price");
 assert.equal(C.buy(c,"source:0","1").count,1);
 close(10**C.production(c),30,"initial production");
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

// Fixed-budget checkpoints from the adopted pacing comparison. Each amount is independent.
for(const [kind,logBudget,expected] of [["moment",6,23],["source",12,33],["engraving",1,22]]){
 const c=C.fresh();c.sourceUnlocked=c.engravingUnlocked=true;
 c.orbs=c.existence=logBudget;
 assert.equal(C.buy(c,kind+":0","MAX").count,expected,kind+" budget");
 assert.equal(C.buy(c,kind+":0","1").count,0,kind+" cannot afford another");
}
// v3.75: old acquired steps retain their advantage under the new scale.
{
 const src=C.fresh();src.moment[0]=100;src.sourceUnlocked=true;src.engravingUnlocked=true;src.convergenceCount=1;
 src.front=0;src.sources[0]={rank:0,level:442};src.engraving[0]=10;src.engraving[1]=10;src.engraving[2]=10;
 src.runEarned=6;const oldData=JSON.parse(C.encode(src));delete oldData.pacing;
 const migrated=C.decode(JSON.stringify(oldData));
 close(10**C.expectedTap(migrated),(1+180*100)*(1+.06*10),"grandfathered manual effect");
 assert.ok(10**C.sourceOutput(migrated,0,442)>2*15*331808*(1+.06*10),"old source effect protected");
 close(10**C.convergenceQuote(migrated).reward,.001*(1+.08*10),"old reward");
 assert.equal(C.effectPreview(migrated,{kind:"moment",i:0,level:100},1).delta,"+153/tap");
 assert.deepEqual(C.decode(C.encode(migrated)),migrated);
 assert.throws(()=>C.decode(JSON.stringify({...oldData,pacing:{version:1,moment0:101,sources:Array(30).fill(0),engraving:Array(12).fill(0)}})));
 assert.ok(C.converge(migrated));assert.equal(migrated.pacing.moment0,0);assert.ok(migrated.pacing.sources.every(x=>x===0));assert.equal(migrated.pacing.engraving[0],10);
 const legacyHost=G.createState(NOW,"normal",true);delete legacyHost.compactEconomy.pacing;delete legacyHost.boost.pacingVersion;delete legacyHost.boost.selectedMultiplier;delete legacyHost.boost.longtermMigration;
 legacyHost.boost.trialLevels=[10,10,12,3,16];legacyHost.boost.seconds=25200;
 const oldRaw=JSON.stringify(legacyHost);
 const data=new Map([[KEYS.compact,oldRaw]]);
 const db={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
 const store=new SaveStore(db,"normal","migration",{compact:true}),result=store.load(NOW),state=result.state;
 assert.equal(result.blocked,undefined);assert.equal(data.get(KEYS.compact+".before-v375-pacing"),oldRaw);
 assert.equal(state.boost.seconds,25200);assert.deepEqual(state.boost.trialLevels,[210,210,12,3,32]);
 const v=G.boostValues(state);assert.equal(v.capacity,25200);assert.equal(v.offlineRate,1);assert.equal(v.timeMultiplier,10);close(v.consumptionFactor,.2,"old efficiency");
 assert.deepEqual(decode(encode(state),"normal",true).boost,state.boost);
 const invalid=structuredClone(state);invalid.boost.selectedMultiplier=11;assert.throws(()=>G.validateState(invalid));
 store.write(state);assert.equal(data.get(KEYS.compact+".before-v375-pacing"),oldRaw);
 assert.deepEqual(store.load(NOW).state.boost.trialLevels,[210,210,12,3,32],"migrate only once");
 for(const failure of ["full","mismatch","previous"]){
  const archive=KEYS.compact+".before-v375-pacing",files=new Map([[KEYS.compact,oldRaw]]);
  if(failure==="previous")files.set(archive,"other snapshot");
  const database={getItem:k=>files.get(k)??null,setItem(k,v){
    if(k===archive&&failure==="full")throw Error("quota");
    files.set(k,k===archive&&failure==="mismatch"?"truncated":v);
  }};
  const m=new SaveStore(database,"normal","failure",{compact:true}),r=m.load(NOW);
  assert.equal(r.blocked,true);assert.throws(()=>m.write(r.state));
  assert.equal(files.get(KEYS.compact),oldRaw);
  if(failure==="previous")assert.equal(files.get(archive),"other snapshot");
 }
 console.log("PASS v375 fixed budgets, old effects, equivalent BOOST levels, migration once, backup failure protection");
}
{
 const s=G.createState(NOW,"normal",true);
 const cfg=G.boostConfig(s);
 for(const [lv,cap] of [2,3,5,10,15,20,30,40,60].entries()){
  const fresh=G.createState(NOW,"normal",true);fresh.boost.trialLevels[3]=lv;
  assert.equal(G.boostTimeMultiplier(fresh),cap);
  for(let k=1;k<=61;k++)assert.equal(G.selectBoostMultiplier(fresh,k).ok,k<=cap&&([2,3,5].includes(k)||k>=10));
  assert.ok(G.selectBoostMultiplier(fresh,null).ok);assert.equal(G.boostTimeMultiplier(fresh),cap);
 }
 for(let i=0;i<22;i++){
  s.boost.seconds=G.boostValues(s).capacity;
  const before=s.boost.seconds,q=G.boostTrialPurchaseQuote(s,2);assert.ok(q.ok&&q.cost<=before,"capacity purchasable "+i);
  assert.ok(G.buyBoostTrialUpgrade(s,2).ok);assert.equal(s.boost.seconds,before-q.cost);
 }
 assert.equal(G.boostValues(s).capacity,604800);assert.equal(G.boostTrialPurchaseQuote(s,2).ok,false);
 for(const index of [0,1,3,4]){
  const target=cfg.limits[index]??25;
  for(let i=0;i<target;i++){s.boost.seconds=604800;assert.ok(G.buyBoostTrialUpgrade(s,index).ok,"upgrade reachable "+index+":"+i);}
 }
 assert.equal(G.boostValues(s).maxTimeMultiplier,60);
 assert.ok(G.selectBoostMultiplier(s,37).ok);assert.equal(G.boostTimeMultiplier(s),37);
 for(const v of [0,9,61,10.5,NaN,Infinity,"10"])assert.equal(G.selectBoostMultiplier(s,v).ok,false);
 assert.ok(G.selectBoostMultiplier(s,60).ok);s.boost.seconds=604800;s.boost.active=true;
 const r=G.advance(s,NOW+1000);close(r.gameSeconds,60,"60x real-time speed");close(s.boost.seconds,604800-59*.2,"60x spend");
 s.boost.seconds=1;s.boost.active=true;const last=G.advance(s,NOW+2000);close(last.gameSeconds,6,"partial depletion then x1");assert.equal(s.boost.seconds,0);assert.equal(s.boost.active,false);
 G.advance(s,NOW+2000+30*86400000,{offline:true});assert.equal(s.boost.seconds,604800);assert.equal(s.boost.active,false);
 assert.equal(G.boostValues(G.createState(NOW,"normal")).capacity,3600);
 assert.equal(G.boostConfig(G.createState(NOW,"normal")).limits[2],12);
 console.log("PASS v375 7-day cap, all five reachable paths, custom 37x/60x, exact spend, depletion, offline-only accrual");
}
{
 const c=C.fresh();C.earn(c,C.parse("1e100"));c.engravingUnlocked=true;c.convergenceCount=1;
 for(const i of C.engravingOrder)c.engraving[i]=1;
 Object.assign(c.settings,{moment:true,source:true,engraving:true});
 const a=C.decode(C.encode(c)),b=C.decode(C.encode(c));
 const start=performance.now();compactAdvance(a,64.8,1);const elapsed=performance.now()-start;
 for(let i=0;i<64;i++)C.tick(b,1,{skipConvergence:true,wallSeconds:0});C.tick(b,.8,{skipConvergence:true,wallSeconds:0});
 assert.deepEqual(a.moment,b.moment);assert.deepEqual(a.sources,b.sources);assert.deepEqual(a.engraving,b.engraving);
 close(a.orbs,b.orbs,"high speed batch parity");close(a.runEarned,b.runEarned,"high speed earning parity");
 assert.ok(elapsed<1000,"64.8 game seconds with automation took "+elapsed+"ms");
 console.log("PASS v375 high-speed automation sequential parity",elapsed.toFixed(1)+"ms");
}

// v3.82: the next grade costs less than the current grade's 15th level.
for(let rank=0;rank<29;rank++){
 const price=(r,l)=>C.unit(econ,row("source",r,l,r));
 assert.ok(price(rank,13)<price(rank+1,0)&&price(rank+1,0)<price(rank,14),"grade "+rank);
}
for(const start of [0,22,24,140,595,599,600,601]){
 const card=row("moment",0,start);
 let sum=C.Z;
 for(let n=1;n<=40;n++){
   sum=C.add(sum,C.unit(econ,card,start+n-1));
   close(C.cost(econ,card,n),sum,"moment bulk crossing "+start);
 }
}
for(const order of ["grade","cheap"]){
 const c=C.fresh();C.earn(c,6);C.buy(c,"source:0","1");c.orbs=C.Z;
 for(let t=0;t<10800&&c.front<2;t++){
  const previous=c.front;C.tick(c,1);C.buyAll(c,"source",order);
  if(previous!==c.front)assert.equal(c.sources[previous].level,C.sourceRevealLevel);
 }
 assert.equal(c.front,2);
}
console.log("PASS v381 29 grade transitions, both source priorities, bulk price boundaries");

// v3.82: source investment must not be starved by simultaneous moment purchases.
for(const priority of ["grade","cheap"]){
 const c=C.fresh();c.engravingUnlocked=true;c.convergenceCount=1;
 c.engraving[C.eid.sourceAuto]=c.engraving[C.eid.momentAuto]=1;
 Object.assign(c.settings,{source:true,moment:true});c.settings.priority.source=priority;
 C.earn(c,6);C.buy(c,"source:0","1");c.orbs=C.Z;
 for(let i=0;i<480&&c.front<1;i++)C.tick(c,1);
 assert.ok(c.front>=1,"source 02 within eight minutes "+priority);
 assert.ok(c.moment.some(Boolean),"moment upgrades still purchased");
 if(priority==="grade")assert.equal(c.sources[0].level,14);
 c.settings.master=false;const before=JSON.stringify(c.sources);C.tick(c,1);
 assert.equal(JSON.stringify(c.sources),before);
}
console.log("PASS v382 simultaneous purchase and master pause");

// Cheap automation protects the current grade while retaining saved preferences.
{
 const c=C.fresh();c.engravingUnlocked=true;c.convergenceCount=1;
 c.engraving[C.eid.sourceAuto]=c.engraving[C.eid.momentAuto]=1;
 Object.assign(c.settings,{source:true,moment:true});c.settings.priority.source="cheap";
 C.earn(c,6);C.buy(c,"source:0","1");c.orbs=C.Z;
 let second=0,third=0;
 for(let t=1;t<=2400&&!third;t++){
  C.tick(c,1);
  if(!second&&c.front===1)second=t;
  if(c.front>=2)third=t;
 }
 assert.equal(second,290);
 assert.equal(third,2205);
 assert.deepEqual(c.sources.slice(0,3).map(x=>x.level),[14,14,1]);
 assert.equal(C.decode(C.encode(c)).settings.priority.source,"cheap");
}
