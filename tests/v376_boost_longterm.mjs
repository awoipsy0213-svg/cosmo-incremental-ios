import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as G from "../game.mjs";
import {COMPACT_BOOST} from "../balance-config.mjs";
import {SaveStore,KEYS,encode,decode,checksum} from "../save.mjs";

const NOW=1800000000000;
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
let passed=0;
const check=(label,fn)=>{fn();passed++;console.log("PASS v376",label);};
const close=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),label+": "+a+" vs "+b);

function v1State(levels=[20,20,22,8,32],seconds=12345.678){
  const s=G.createState(NOW,"normal",true);
  s.intro.complete=true;s.intro.touches=8;
  s.boost.pacingVersion=1;delete s.boost.longtermMigration;
  s.boost.trialLevels=[...levels];s.boost.seconds=seconds;
  s.boost.selectedMultiplier=levels[3]>=7?37:10;
  s.boost.accounting={earned:1000.5,spent:10,upgrade:20,discarded:30,pending:0,
    entries:[{at:NOW,kind:"earned",seconds:1000.5,note:"fixture"}]};
  return s;
}
function storageOf(map){
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
}

check("release identifiers and uncapped gain paths",()=>{
  assert.equal(COMPACT_BOOST.version,2);
  assert.deepEqual(COMPACT_BOOST.limits,[null,null,22,8,32]);
  assert.ok(read("app.mjs").includes('const APP_RELEASE="3.81"'));
  assert.ok(read("index.html").includes('id="buildLabel" hidden aria-hidden="true">3.81</span>'));
  assert.ok(read("update.html").includes('const RELEASE="3.81"'));
  assert.ok(read("sw.js").includes('const APP_RELEASE = "3.81"'));
  assert.ok(read("app.mjs").includes("gainPreview"),"purchase preview shows gain delta");
  assert.ok(!read("app.mjs").includes("Lv.${levels[i]} / ${trialConfig.limits[i]}"),"no MAX badge for uncapped paths");
});

check("rate formula and milestones",()=>{
  close(G.compactBoostRatePerHour(0,0),900,"lv0");
  for(const [lv,minutes] of [[20,28.69],[100,47.12],[500,79.88],[1000,100.53],[10000,216.36]])
    assert.ok(Math.abs(G.compactBoostRatePerHour(lv,lv)/60-minutes)<0.01,"milestone "+lv);
  const s=G.createState(NOW,"normal",true);s.boost.trialLevels=[210,210,22,8,32];
  close(G.boostValues(s).offlineRate,1,"equivalent lv210 rate");
  assert.equal(G.boostValues(s).capacity,604800);
  assert.equal(G.boostValues(s).maxTimeMultiplier,60);
  close(G.boostValues(s).consumptionFactor,.2,"efficiency cap kept");
});

check("rational price, asymptote and purchase beyond old cap",()=>{
  assert.equal(G.compactBoostPrice(0,0),300);
  assert.equal(G.compactBoostPrice(1,0),600);
  let prevB=0,prevM=0;
  for(const lv of [0,1,2,5,10,35,93,210,1000,10000,1000000]){
    const b=G.compactBoostPrice(0,lv),m=G.compactBoostPrice(1,lv);
    assert.ok(b>prevB&&m>prevM&&b<64800&&m<64800,"monotone below asymptote "+lv);
    prevB=b;prevM=m;
  }
  const s=G.createState(NOW,"normal",true);
  s.boost.trialLevels=[210,210,22,8,32];s.boost.seconds=604800.25;
  for(const index of [0,1]){
    const q=G.boostTrialPurchaseQuote(s,index);
    assert.ok(q.ok&&q.cost===G.compactBoostPrice(index,210));
    const before=s.boost.seconds;
    assert.ok(G.buyBoostTrialUpgrade(s,index).ok);
    assert.equal(s.boost.trialLevels[index],211);
    close(s.boost.seconds,before-q.cost,"exact debit keeps fraction");
  }
  for(const index of [2,3,4])
    assert.equal(G.boostTrialPurchaseQuote(s,index).ok,false,"other caps kept "+index);
  const poor=G.createState(NOW,"normal",true);poor.boost.seconds=299.999;
  assert.equal(G.boostTrialPurchaseQuote(poor,0).ok,false);
  poor.boost.seconds=300;assert.ok(G.buyBoostTrialUpgrade(poor,0).ok);
  assert.equal(poor.boost.seconds,0);
});

check("equivalent level table",()=>{
  assert.deepEqual([0,1,5,10,15,20].map(G.compactBoostEquivalentLevel),[0,2,10,35,93,210]);
});

check("all 441 legacy combinations migrate without loss",()=>{
  for(let b=0;b<=20;b++)for(let m=0;m<=20;m++){
    const before=v1State([b,m,12,3,16],999.125);
    const accounting=structuredClone(before.boost.accounting);
    const after=G.validateState(before,"normal",{sourceChecksum:"0123abcd",now:NOW});
    assert.equal(after.boost.pacingVersion,2);
    assert.deepEqual(after.boost.trialLevels,
      [G.compactBoostEquivalentLevel(b),G.compactBoostEquivalentLevel(m),12,3,16]);
    assert.equal(after.boost.seconds,999.125);
    assert.equal(after.boost.selectedMultiplier,before.boost.selectedMultiplier);
    assert.deepEqual(after.boost.accounting,accounting);
    assert.deepEqual(after.boost.longtermMigration.previousLevels,[b,m]);
    assert.deepEqual(after.boost.longtermMigration.convertedLevels,after.boost.trialLevels.slice(0,2));
    assert.equal(after.boost.longtermMigration.source,"v375");
    assert.equal(after.boost.longtermMigration.sourceChecksum,"0123abcd");
    const oldRate=900*(1+.05*b)*(1+.05*m);
    assert.ok(G.compactBoostRatePerHour(after.boost.trialLevels[0],after.boost.trialLevels[1])>=oldRate-1e-9,
      "rate not reduced "+b+"/"+m);
    // Idempotent: validating the migrated state changes nothing.
    assert.deepEqual(G.validateState(after,"normal").boost,after.boost);
  }
});

check("pre-v375 chain, over-cap balance and roundtrip",()=>{
  const legacy=G.createState(NOW,"normal",true);
  delete legacy.compactEconomy.pacing;delete legacy.boost.pacingVersion;
  delete legacy.boost.selectedMultiplier;delete legacy.boost.longtermMigration;
  legacy.boost.trialLevels=[10,10,12,3,16];legacy.boost.seconds=700000.5;
  const after=G.validateState(legacy,"normal");
  assert.deepEqual(after.boost.trialLevels,[210,210,12,3,32]);
  assert.equal(after.boost.seconds,700000.5,"over-cap balance preserved");
  assert.equal(after.boost.longtermMigration.source,"pre-v375");
  assert.deepEqual(after.boost.longtermMigration.previousLevels,[20,20]);
  assert.deepEqual(decode(encode(after),"normal",true).boost,after.boost);
});

check("invalid migration inputs are rejected, never guessed",()=>{
  const bad=(mutate,label)=>{const s=v1State();mutate(s);assert.throws(()=>G.validateState(s,"normal"),undefined,label);};
  bad(s=>{s.boost.trialLevels[0]=21;},"legacy level above 20");
  bad(s=>{s.boost.trialLevels[1]=1.5;},"non-integer level");
  bad(s=>{s.boost.trialLevels[0]=-1;},"negative level");
  bad(s=>{s.boost.seconds=NaN;},"non-finite balance");
  bad(s=>{s.boost.pacingVersion=3;},"unknown pacing version");
  bad(s=>{s.boost.longtermMigration={version:1};},"marker on unmigrated save");
  const migrated=G.validateState(v1State(),"normal");
  const noMarker=structuredClone(migrated);delete noMarker.boost.longtermMigration;
  assert.throws(()=>G.validateState(noMarker,"normal"),/移行記録/);
  const forged=structuredClone(migrated);forged.boost.longtermMigration.convertedLevels=[1,1];
  assert.throws(()=>G.validateState(forged,"normal"),/移行記録/);
  const capped=structuredClone(migrated);capped.boost.trialLevels[2]=23;
  assert.throws(()=>G.validateState(capped,"normal"),/BOOST試験強化/);
  const huge=structuredClone(migrated);huge.boost.trialLevels[0]=Number.MAX_SAFE_INTEGER;
  assert.ok(G.validateState(huge,"normal"),"safe-integer level accepted");
  huge.boost.seconds=604800;
  assert.equal(G.boostTrialPurchaseQuote(huge,0).ok,false,"no overflow purchase");
  const normal=G.createState(NOW,"normal");
  normal.boost.longtermMigration=migrated.boost.longtermMigration;
  assert.throws(()=>G.validateState(normal,"normal"),/混在/,"marker must not leak into legacy save");
  const lab=G.createState(NOW,"lab");lab.boost.trialLevels=[1,0,0,0,0];
  assert.throws(()=>G.validateState(lab,"lab"),/lab混在/);
});

check("store load archives original, write switches atomically once",()=>{
  const raw=JSON.stringify(v1State());
  const data=new Map([[KEYS.compact,raw]]);
  const store=new SaveStore(storageOf(data),"normal","tab-a",{compact:true});
  const result=store.load(NOW);
  assert.equal(result.blocked,undefined);
  assert.equal(data.get(KEYS.compact+".before-boost-longterm"),raw);
  assert.deepEqual(result.state.boost.trialLevels,[210,210,22,8,32]);
  assert.equal(result.state.boost.longtermMigration.sourceChecksum,checksum(raw));
  store.write(result.state);
  assert.equal(data.has(KEYS.compact+".boost-longterm-tmp"),false,"temp key cleaned");
  assert.equal(data.get(KEYS.compact+".before-boost-longterm"),raw,"archive untouched");
  const reloaded=new SaveStore(storageOf(data),"normal","tab-b",{compact:true}).load(NOW);
  assert.deepEqual(reloaded.state.boost.trialLevels,[210,210,22,8,32],"migrate only once");
  assert.equal(reloaded.state.boost.longtermMigration.sourceChecksum,checksum(raw));
});

check("archive failure blocks writes and preserves original",()=>{
  const raw=JSON.stringify(v1State());
  const archive=KEYS.compact+".before-boost-longterm";
  for(const failure of ["full","mismatch","previous"]){
    const data=new Map([[KEYS.compact,raw]]);
    if(failure==="previous")data.set(archive,"other snapshot");
    const db={getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),
      setItem(k,v){if(k===archive&&failure==="full")throw Error("quota");
        data.set(k,k===archive&&failure==="mismatch"?"truncated":String(v));}};
    const store=new SaveStore(db,"normal","tab-f",{compact:true});
    const result=store.load(NOW);
    assert.equal(result.blocked,true,failure);
    assert.throws(()=>store.write(result.state));
    assert.equal(data.get(KEYS.compact),raw,failure+" primary untouched");
    if(failure==="previous")assert.equal(data.get(archive),"other snapshot");
  }
});

check("temp/main write failure and multi-tab change keep original",()=>{
  const raw=JSON.stringify(v1State());
  for(const failure of ["temp","main","race"]){
    const data=new Map([[KEYS.compact,raw]]);
    const db={getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),
      setItem(k,v){
        if(failure==="temp"&&k.endsWith(".boost-longterm-tmp"))throw Error("quota");
        if(failure==="main"&&k===KEYS.compact&&String(v)!==raw)throw Error("quota");
        data.set(k,String(v));
        if(failure==="race"&&k.endsWith(".boost-longterm-tmp"))data.set(KEYS.compact,"other-tab-save");
      }};
    const store=new SaveStore(db,"normal","tab-w",{compact:true});
    const result=store.load(NOW);
    assert.equal(result.blocked,undefined,failure+" load");
    assert.throws(()=>store.write(result.state),undefined,failure);
    assert.equal(data.get(KEYS.compact),failure==="race"?"other-tab-save":raw,failure+" primary preserved");
    assert.equal(data.get(KEYS.compact+".before-boost-longterm"),raw,failure+" archive preserved");
  }
});

check("import of a v3.75 backup migrates with pre-import archive",()=>{
  const data=new Map();
  const store=new SaveStore(storageOf(data),"normal","tab-i",{compact:true});
  const current=store.load(NOW).state;store.write(current);
  const before=data.get(KEYS.compact);
  const imported=store.import(JSON.stringify(v1State([10,20,22,8,32],42.5)),NOW+1000);
  assert.deepEqual(imported.boost.trialLevels,[35,210,22,8,32]);
  assert.equal(imported.boost.seconds,42.5);
  assert.equal(data.get(KEYS.compact+".before-import"),before);
  assert.equal(data.has(KEYS.compact+".boost-longterm-tmp"),false);
  assert.deepEqual(decode(data.get(KEYS.compact),"normal",true).boost.trialLevels,[35,210,22,8,32]);
});

console.log("PASS v376 BOOST long-term gain, price, migration and save protection ("+passed+" checks)");

check("v377 integer BOOST price agrees with exact rational rounding",()=>{
  for(const index of [0,1])for(const lv of [0,1,20,210,1080,100000,69660000,2**48,Number.MAX_SAFE_INTEGER-1]){
    const n=BigInt(lv),den=n+1080n;
    const expected=(BigInt(index?600:300)*1080n+64800n*n+den-1n)/den;
    assert.equal(G.compactBoostPrice(index,lv),Number(expected));
  }
});
