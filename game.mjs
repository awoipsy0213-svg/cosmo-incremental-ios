import {CONFIG,COMPACT_BOOST} from "./balance-config.mjs";
import {C,isCompact,freshCompact,unpack,fromLog,toLog,executeCompact,validateCompact,compactQuote,compactBulkQuote,compactConvergenceQuote,compactAdvance,compactSetting} from "./compact-campaign-v357.mjs";
export {isCompact,compactQuote,compactBulkQuote};
import {TIME_EFFECTS,conceptLevelCost,conceptBonuses,conceptActive,residueWeights} from "./time-confirmed-v4.mjs";
import {freshTimeGrowth,ensureTimeGrowth,addTimeResidue,resolveRecognitions,growthWeights,growthBonuses,growthEffect,advanceTimeResidues} from "./time-growth-v350.mjs";
import {UNIVERSE_RESOURCE_RULES,eligibleResourceWeights,pickWeightedResource,investmentDelta,collapsePressureFactor,collapseHazardPerMinute} from "./universe-confirmed-v4.mjs";
import {KNOWLEDGE_IDS,addKnowledge,knowledgeLevel,coreRequirements,makeCoreState,advanceCore,autoPlanetAvailable} from "./universe-progression-v316.mjs";
import {INTERFERENCE_RULES,R1_RESOURCE_IDS,STABILIZING_RESOURCES,resourceSpendPlan,induceResourceCost,interferenceKnowledgeReady} from "./universe-interference-v318.mjs";
import {ENGRAVING_IDS,ENGRAVING_AUTO_CONVERGE_ID,AUTO_CONVERGE_MIN_INTERVAL_MS,AUTO_CONVERGE_DEFAULT_MIN_REWARD,engravingSlots,engravingPurchaseQuote,engravingTrialUpgradeQuote,engravingTrialTotal,ENGRAVING_TRIAL,validRewardThreshold} from "./engraving-rules-v317.mjs";
import {ENGRAVING_EFFECTS,engravingTapFactor,engravingSourceFactor,engravingCriticalRate,engravingCriticalMultiplier,engravingSourceTuningFactor,engravingLevel,engravingPurchaseFactor,engravingTapSourceSeconds,engravingRepeatTaps,engravingRepeatEvery,engravingOrbAward,engravingConvergenceCostFactor,engravingConvergenceRewardFactor,engravingRetainedLevels,engravingAutoTapRate,engravingAutoMomentRate,engravingAutoSourceRate,engravingAutoEfficient,engravingConvergenceControl,ENGRAVING_AUTO_BATCH_LIMIT,freshEngravingRuntime} from "./engraving-effects-v333.mjs";
import {FINAL_EFFECTS,ownsSourceFinal,sourceFinalMarker,sourcePlusMultiplier} from "./source-effects-v315.mjs";
import {BULK_ENGRAVING_ID,AUTOMATIC_ENGRAVING_ID,PRESET_ENGRAVING_ID,ENGRAVING_AUTO_MAX_BATCH,ENGRAVE_ORDER,ENGRAVE_MODES,freshRunPurchases,freshAutoEngraving,freshPresetSystem,recordRunPurchase,retainedMap,engravingInterval,planAllows,verifyPlanEntry,snapshotPreset,validateRunPurchaseMap,validatePresets} from "./engraving-v342.mjs";
export {engravingTrialUpgradeQuote};
import {freshTelemetry,sampleActualOrbs,recordOfflineReport,recordConvergence,validateTelemetry} from "./telemetry-v319.mjs";
import {cleanMomentPrefs} from "./moment-filter.mjs";
import * as SETSUNA from "./setsuna-rules-v39.mjs";
import {CONTENT} from "./content.mjs";
import {PROPOSED,resourcePrototype,trialResourceWeights,naturalGrowthFactors,boostTrialCost} from "./design-proposals.mjs";
import {A,str,seriesCost,maxAffordable,formatOrbAmount} from "./numbers.mjs";

const clone=x=>JSON.parse(JSON.stringify(x));
const finite=(n,fallback=0)=>typeof n==="number"&&Number.isFinite(n)?n:fallback;
const integer=(n,max=Number.MAX_SAFE_INTEGER)=>Math.max(0,Math.min(max,Math.floor(finite(n))));
const STAT_IDS=CONTENT.stats.map(x=>x.id);
const SOURCE_IDS=CONTENT.sources.map(x=>x.id);
const CONCEPT_IDS=CONTENT.concepts.map(x=>x.id);
const RESOURCE_IDS=CONTENT.resources.map(x=>x.id);
const modeSet=new Set(["1","10","NEXT","MAX"]);
export const MAX_LEVELS_PER_ACTION=3000; // U-06: MAX is repeatable in bounded transactions.
const MOMENT_IDS=CONTENT.moment.map(x=>x.id);
// Grade is the authored upgrade-series order, not its current (inflating) price.
const PURCHASE_GRADE={moment:new Map(MOMENT_IDS.map((id,index)=>[id,index])),
  source:new Map(SOURCE_IDS.map((id,index)=>[id,index])),
  engraving:new Map(ENGRAVING_IDS.map((id,index)=>[id,index]))};
function comparePurchasePriority(kind,priority,a,b){
  const ranks=PURCHASE_GRADE[kind],ar=ranks.get(a.id)??-1,br=ranks.get(b.id)??-1;
  if(priority==="grade"||priority==="expensive")return br-ar||a.cost.cmp(b.cost);
  return a.cost.cmp(b.cost)||ar-br;
}
function sortAffordablePurchaseOffers(s,kind,priority,offers){
  const chosen=priority==="auto"?(engravingAutoEfficient(s)?"efficient":"cheap"):priority;
  if(chosen==="efficient"&&["moment","source"].includes(kind)){
    if(kind==="source"){
      for(const o of offers)o.score=sourceNextGain(s,o.id).div(o.cost);
    }else{
      const before=tapPower(s).add(production(s));
      for(const o of offers){
        s.moment[o.id]++;
        try{
          const after=tapPower(s).add(production(s));
          o.score=after.cmp(before)>0?after.sub(before).div(o.cost):A(0);
        }finally{s.moment[o.id]--;}
      }
    }
    offers.sort((a,b)=>b.score.cmp(a.score)||comparePurchasePriority(kind,"cheap",a,b));
  }else offers.sort((a,b)=>comparePurchasePriority(kind,chosen,a,b));
  return offers;
}
// Shared sorting contract for manual bulk and unattended purchases.
// Only affordable offers are passed; sorting neither changes prices nor levels.
export function affordablePriorityOrder(s,kind,priority="cheap",selectedIds=null){
  const ids=kind==="moment"?MOMENT_IDS:kind==="source"?SOURCE_IDS:kind==="engraving"?ENGRAVING_IDS:null;
  if(!ids||!["cheap","grade","expensive","efficient","auto"].includes(priority)||
    priority==="efficient"&&(kind==="engraving"||!engravingAutoEfficient(s)))return [];
  const targets=selectedIds===null?ids:ids.filter(id=>selectedIds.includes(id));
  const offers=[];
  for(const id of targets){
    if(kind==="engraving"){
      const owned=s.engraving.owned.includes(id);
      const q=owned?engravingTrialUpgradeQuote(s,id):engravingPurchaseQuote(s,id);
      if(q.ok&&q.price!==undefined)offers.push({id,cost:A(q.price)});
    }else{
      const q=purchaseQuote(s,kind,id,"1");
      if(q.enabled)offers.push({id,cost:A(q.cost)});
    }
  }
  return sortAffordablePurchaseOffers(s,kind,priority,offers).map(o=>o.id);
}
const freshMoment=()=>Object.fromEntries(MOMENT_IDS.map(id=>[id,0]));
const add=(a,b)=>A(a).add(b).toString();
const sub=(a,b)=>A(a).sub(b).toString();
const unknown="今はこの力を使えません。";
export function engravingPlaytestFactor(s){
  return A(1).add(A(engravingTrialTotal(s)).mul(ENGRAVING_TRIAL.sharedBonusPerExtraLevel));
}

export function createState(now=Date.now(),mode="normal",compact=false) {
  if(compact&&mode!=="normal")throw Error("新経済版は独立した通常データ専用です");
  const result={
    schemaVersion:CONFIG.schemaVersion,version:CONFIG.version,mode,
    createdAt:now,lastWall:now,revision:0,
    intro:{touches:0,complete:false},
    orbs:"0",totalOrbs:"0",runOrbsEarned:"0",runOrbsEvidence:"verified",surplusExistence:"0",totalExistenceEarned:"0",
    moment:freshMoment(),momentRuntime:freshMomentRuntime(),
    sources:Object.fromEntries(SOURCE_IDS.map(id=>[id,{level:0,plus:0,effects:[]}])),
    sourceCycle:{reached:[],unlocked:false},
    convergenceCount:0,purchaseMode:"1",
    time:{unlocked:false,revealedDirections:1,selected:[0],weights:[100,0,0,0,0,0],
      elapsed:0,worldSeconds:0,eventHappened:false,residues:{},concepts:{},common:0,
      residueAccumulator:0,miracles:[],allocationHistory:{},growth:freshTimeGrowth()},
    universe:{unlocked:false,planets:[],nextPlanetId:1,selectedPlanetId:null,
      maxPlanets:1,collapseCount:0,resources:{},discoveredResources:[],
      receiptMode:null,resourceAccumulator:0,unlockedRanks:[1],autoGenerate:false,autoAccumulator:0,autoReserve:0,knowledge:{},interference:{transfers:[],nextTransferId:1,lastInduceAt:0,stabilizeCooldowns:{}}},
    life:{unlocked:false},
    // Separate experiment flag; never active in normal saves.
    trial:{enabled:false},
    engraving:{active:[],draft:null,observationUnlocked:false,owned:[],equipped:[],levels:{},trialLevels:{},
      autoConverge:{enabled:false,minReward:AUTO_CONVERGE_DEFAULT_MIN_REWARD,minSteps:1,lastAt:0,
        mode:"ready",intervalSeconds:60,intervalMinutes:1,targetRunOrbs:"1000"},
      autoBuy:{moment:{enabled:true,priority:"auto",intervalSeconds:1},
        source:{enabled:true,priority:"auto",intervalSeconds:1}},
      runtime:freshEngravingRuntime(),runPurchases:freshRunPurchases(),autoEngraving:freshAutoEngraving(),presetSystem:freshPresetSystem()},
    boost:{seconds:0,active:false,upgrades:[0,0,0,0,0],trialLevels:[0,0,0,0,0],accounting:freshBoostAccounting(),
      timeOnlyMigration:{version:1,at:now,previousActive:null,source:"new"}},
    counters:{taps:0,orbsSpent:"0",sourcePurchases:0,conversions:0,onlineSeconds:0,offlineSeconds:0},
    achievements:[],events:[],telemetry:freshTelemetry(),settings:{compact:true,showPurchaseHints:true,affordableOnly:false,bulkOrder:"cheap",holdToBuy:true,hapticTap:false,feedbackSound:false,showResidueFeedback:true,reducedMotion:false,highContrast:false,
      lowPower:false,confirmConvergence:true,confirmBulkPurchase:false,confirmMaxPurchase:false,showOffline:true,notation:"auto",
      existenceLastTab:"moment",automationStage:"existence",automationEnabled:true,confirmEngravingPurchase:false,confirmEngravingUpgrade:false,
      confirmBoostUpgrade:false,confirmSourceBreakthrough:true,confirmInterference:true,
      confirmCoreFormation:true,confirmSaveImport:true,confirmSaveRestore:true,
      momentFavorites:[],momentGroup:"0",momentFilter:"all"},
    migration:null
  };
  if(compact){result.compactEconomy=freshCompact();result.boost.pacingVersion=COMPACT_BOOST.version;result.boost.selectedMultiplier=null;
   result.boost.longtermMigration={version:1,decision:"DEC-20261224-001",source:"new",at:now,previousLevels:[0,0],convertedLevels:[0,0],sourceChecksum:null};
   result.purchaseMode="MAX";result.settings.bulkOrder="grade";}
  return result;
}
export function event(s,text,now=Date.now()) {
  s.events.push({at:now,text:String(text).slice(0,500)});
  s.events=s.events.slice(-150);
}
// BOOST-Q209: preserve cumulative accounting independently of the capped
// recent display window. Past saves are not retroactively assigned activity.
const BOOST_ACCOUNT_KINDS=["earned","spent","upgrade","discarded","pending"];
const BOOST_AUDIT_LIMIT=100;
export function freshBoostAccounting(){
  return {earned:0,spent:0,upgrade:0,discarded:0,pending:0,entries:[]};
}
function recordBoostAccounting(s,kind,seconds,at,note="",interval=null){
  if(!BOOST_ACCOUNT_KINDS.includes(kind)||!Number.isFinite(seconds)||seconds<=0)return;
  const ledger=s.boost.accounting??(s.boost.accounting=freshBoostAccounting());
  ledger[kind]+=seconds;
  ledger.entries.push({...{at,kind,seconds,note:String(note).slice(0,80)},
    ...(interval?{interval}:{} )});
  if(ledger.entries.length>BOOST_AUDIT_LIMIT)ledger.entries.splice(0,ledger.entries.length-BOOST_AUDIT_LIMIT);
}
function achievement(s,id,text) {
  if(s.achievements.includes(id))return false;
  s.achievements.push(id);if(text)event(s,text);
  return true;
}
export function existence(s) {
  return s.intro.complete?A(1).add(s.surplusExistence):A(0);
}
// DEC-20261124-017: only earned orbs in the active run count. The
// existing persisted Time flag is also the permanent Source unlock.
export function timeUnlockProgress(s){
  const target=A(CONFIG.provisional.timeUnlockRunOrbs);
  const earned=A(s.runOrbsEarned??"0");
  // This threshold is bounded at 1e6. Decimal conversion avoids the
  // mantissa-subtraction cancellation error near integer boundaries.
  const remaining=s.time.unlocked||earned.cmp(target)>=0?A(0):
    A(Math.max(0,Number(target.toString())-Number(earned.toString())));
  return {unlocked:s.time.unlocked,earned:earned.toString(),target:target.toString(),remaining:remaining.toString()};
}
export function checkTimeUnlock(s,now=Date.now()){
  if(isCompact(s))return false; // Compact engine is the single unlock authority.
  if(!s.intro.complete||s.time.unlocked||A(s.runOrbsEarned??"0").cmp(CONFIG.provisional.timeUnlockRunOrbs)<0)return false;
  s.time.unlocked=true;event(s,"《時》と《源》を解放した。",now);
  return true;
}
export function addOrbs(s,amount) {
  if(A(amount).cmp(0)<=0)return;
  if(isCompact(s)){if(!s.intro.complete)return;commitCompact(s,executeCompact(s,c=>C.earn(c,toLog(amount))));return;}
  s.orbs=add(s.orbs,amount);s.totalOrbs=add(s.totalOrbs,amount);
  // Count every confirmed earning once, separately from spendable orbs.
  // Old saves may remain legacy-unverified until their first new convergence.
  s.runOrbsEarned=add(s.runOrbsEarned??"0",amount);
  checkTimeUnlock(s);
}
function spendOrbs(s,amount) {
  if(A(s.orbs).cmp(amount)<0)return false;
  s.orbs=sub(s.orbs,amount);
  s.counters.orbsSpent=add(s.counters.orbsSpent,amount);
  return true;
}
export function tapPower(s,now=Date.now()) {
  if(isCompact(s))return fromLog(C.expectedTap(unpack(s)));
  const tap=SETSUNA.tapPreview(setsunaProjection(s,null,now),now)
    .mul(existenceMultiplier(s)).mul(finalTap(s)).mul(engravingPlaytestFactor(s)).mul(engravingTapFactor(s));
  return tap.add(production(s,now).mul(engravingTapSourceSeconds(s)));
}
// Each convergence gives a persistent, additive +1% per 0.01 surplus existence.
// First existence (the protected 1) is not counted: 0.02 surplus => x1.02; 1 => x2.
export function existenceMultiplier(s) { return isCompact(s)?A(C.factor(unpack(s))):A(1).add(s.totalExistenceEarned??"0"); }
// 210 confirmed Setsuna decisions. Time-dependent state persists in schema 31.
const SETSUNA_RUNTIME_KEYS=SETSUNA.RUNTIME_KEYS;
export const freshMomentRuntime=()=>SETSUNA.runtimeDefaults();
function baseProduction(s){return SOURCE_IDS.reduce((sum,id)=>sum.add(sourceProduction(s,id)),A(0));}
function finalTap(s){return ownsSourceFinal(s,"SOURCE_03")?2:1;}
function finalCritRate(s){return ownsSourceFinal(s,"SOURCE_05")?.05:0;}
function finalCritMultiplier(s){return ownsSourceFinal(s,"SOURCE_06")?2:1;}
export function sourceFinalEffectStatus(s,id){
 const effect=FINAL_EFFECTS[id];return effect?{...effect,unlocked:ownsSourceFinal(s,id)}:null;
}
function earnSourceFinal(s,id){
 const x=s.sources[id],spec=FINAL_EFFECTS[id];
 if(!x||!spec||(x.level<CONFIG.confirmed.sourceMaxLevel&&x.plus===0))return false;
 const marker=sourceFinalMarker(id);
 if(x.effects.includes(marker)||x.effects.length>=7)return false;
 x.effects.push(marker);return true;
}
// Common trial gain for every Setsuna grade. The original 30 named effects
// remain separate and keep their own rules and caps.
export function momentEconomicGain(id,level){
  const cfg=CONFIG.provisional.moment[id];
  if(!cfg)throw Error("刹那IDが不正です");
  return cfg.gainCurve?seriesCost(cfg.gainBase,cfg.gainCurve,0,level):A(0);
}
function setsunaProjection(s,rawSource=null,now=Date.now()){
  const t=SETSUNA.fresh(now);
  t.levels=MOMENT_IDS.map(id=>s.moment[id]||0);t.earned=[...t.levels];
  t.economicTapBase=MOMENT_IDS.reduce((sum,id,i)=>t.levels[i]>0?
    sum.add(momentEconomicGain(id,t.levels[i])):sum,A(0)).toString();
  t.cycles=s.convergenceCount;t.taps=s.counters.taps;
  t.sourceLevel=Object.values(s.sources).reduce((n,v)=>n+v.level,0);
  t.sourceMilestones=Object.values(s.sources).reduce((sum,v)=>sum+
    CONFIG.confirmed.sourceMilestones.filter(m=>m<=v.level).length,0);
  t.sourceBase=(rawSource===null?baseProduction(s).div(existenceMultiplier(s)):A(rawSource)).toString();
  t.critExtraRate=finalCritRate(s)+engravingCriticalRate(s);
  t.critExtraMultiplier=finalCritMultiplier(s)*engravingCriticalMultiplier(s);
  Object.assign(t,s.momentRuntime||{});t.wallet="0";t.lastTick=now;
  return t;
}
function rememberSetsuna(s,t){s.momentRuntime=Object.fromEntries(SETSUNA_RUNTIME_KEYS.map(k=>[k,t[k]]));}
export function momentEffects(s){
  const p=setsunaProjection(s);
  return MOMENT_IDS.map((id,i)=>{
    const info={...SETSUNA.effectInfo(p,i),id,level:s.moment[id]};
    if(i===16 && s.moment[id]>0)info.current+=" / 1回 "+(s.moment[MOMENT_IDS[15]]>0?
      formatOrbAmount(SETSUNA.autoExpected(p).mul(existenceMultiplier(s)))+" オーブ":"自動接触が必要");
    if(info.level>0){
      const gain=momentEconomicGain(id,info.level);
      info.current+=" / 基礎+"+formatOrbAmount(gain)+"/tap";
      info.detail+="。基礎タップ加算 "+formatOrbAmount(gain)+" オーブ";
    }
    if(i===14)info.detail+="。奇跡の記録："+(s.momentRuntime?.miracleHistory||[]).length+"件（直近10件まで保持）";
    return info;
  });
}
export function momentAfterQuote(s,i,count){
  if(!Number.isInteger(i)||i<0||i>=MOMENT_IDS.length)return "？？？";
  const t=setsunaProjection(s);
  t.levels[i]=Math.min(CONFIG.provisional.moment[MOMENT_IDS[i]].maxLevel,
    t.levels[i]+Math.max(0,Math.floor(count)||0));
  const effect=SETSUNA.effectInfo(t,i).current;
  const gain=momentEconomicGain(MOMENT_IDS[i],t.levels[i]);
  return gain.cmp(0)>0?effect+" / 基礎+"+formatOrbAmount(gain)+"/tap":effect;
}
export function momentComboView(s,now=Date.now()){
  if(isCompact(s)){const c=unpack(s);return {combo:c.combo,remaining:Math.max(0,1.2-c.lastManualAge)*1000,window:1200,nextMark:null,untilNext:0,multiplier:C.comboFactor(c),stored:"0"};}
  const p=setsunaProjection(s,null,now),expires=p.comboExpire||p.comboUntil||0;
  const remaining=Math.max(0,expires-now);
  const combo=remaining>0?p.combo:0,nextMark=SETSUNA.COMBO_MARKS.find(mark=>mark>combo)??null;
  return {combo,remaining,window:SETSUNA.comboWindow(p),
    nextMark,untilNext:nextMark===null?0:nextMark-combo,
    multiplier:SETSUNA.comboFactor(p),stored:p.stored||"0"};
}
export function sourceResonanceProgress(s){
  const marks=CONFIG.confirmed.sourceMilestones;
  let completed=0,next=null;
  for(const id of SOURCE_IDS){
    const level=s.sources[id]?.level||0;
    completed+=marks.filter(mark=>mark<=level).length;
    const target=marks.find(mark=>mark>level);
    if(target===undefined)continue;
    const remaining=target-level;
    if(next===null||remaining<next.remaining)next={id,level:target,remaining};
  }
  return {completed,total:SOURCE_IDS.length*marks.length,next};
}

// First-level base output; later levels follow each grade's cumulative gain curve.
// Returns Amount to avoid precision/overflow problems for late source tiers.
export function sourcePlusGain(plus){return sourcePlusMultiplier(plus);}
export function sourceProductionPerLevel(id) {
  const i=SOURCE_IDS.indexOf(id);
  if(i<0)throw Error("源IDが不正です");
  return A(CONFIG.provisional.source.perSecondPerLevel[i]);
}
/**
 * Temporary common Source milestone bonus (DEC-20261123-005).
 * Each achieved milestone doubles this Source's entire per-second output:
 * 0 milestones x1, 1 x2, 2 x4, ... 21 x2,097,152.
 * Does not unlock or rewrite unresolved special effects or modify purchase costs.
 */
export function sourceMilestoneMultiplier(level){
  if(!Number.isSafeInteger(level)||level<0)throw Error("源Lvが不正です");
  const completed=CONFIG.confirmed.sourceMilestones.filter(mark=>mark<=level).length;
  return A(2).pow(completed);
}
function sourceOutputAtLevel(s,id,level){
  const v=s.sources[id];
  if(!v)throw Error("源IDが不正です");
  const plus=sourcePlusMultiplier(v.plus);
  const unit=sourceProductionPerLevel(id);
  const cfg=CONFIG.provisional.source;
  const growth=cfg.outputCurves?.[SOURCE_IDS.indexOf(id)]??cfg.productionGrowth;
  const total=seriesCost(unit,growth,0,level);
  return total.mul(sourceMilestoneMultiplier(level)).mul(plus)
    .mul(engravingSourceTuningFactor(s,id))
    .mul(ownsSourceFinal(s,"SOURCE_09")&&id==="SOURCE_09"?2:1)
    .mul(ownsSourceFinal(s,"SOURCE_04")?2:1)
    .mul(existenceMultiplier(s)).mul(engravingPlaytestFactor(s)).mul(engravingSourceFactor(s));
}
/** Total Source output including each cumulative x2 milestone; no price change. */
export function sourceProduction(s,id){
  if(!s.sources?.[id])throw Error("源IDが不正です");
  return sourceOutputAtLevel(s,id,s.sources[id].level);
}
/** Exact marginal output for the next level, including a milestone crossed by that purchase. */
export function sourceNextGain(s,id){
  const v=s.sources?.[id];
  if(!v)throw Error("源IDが不正です");
  if(v.level>=CONFIG.confirmed.sourceMaxLevel)return A(0);
  return sourceOutputAtLevel(s,id,v.level+1).sub(sourceOutputAtLevel(s,id,v.level));
}
export function production(s,now=Date.now()) {
  if(isCompact(s))return fromLog(C.production(unpack(s)));
  return baseProduction(s).mul(SETSUNA.sourceMultiplier(setsunaProjection(s,null,now),now));
}
export function criticalMultiplier(percent,multiplier,rng=Math.random,allowSub100=false) {
  if(!Number.isFinite(percent)||percent<0||!Number.isFinite(multiplier)||multiplier<1)throw Error("Crit設定が不正");
  if(percent>=100)return percent/100*multiplier;
  if(!allowSub100)return percent===0?1:null;
  return rng()<percent/100?multiplier:1;
}
export function tap(s,now=Date.now(),rng=Math.random) {
  if(s.intro.complete && now>s.lastWall)advance(s,now,{offline:false});
  s.counters.taps++;
  if(!s.intro.complete) {
    s.intro.touches++;
    if(s.intro.touches>=CONFIG.provisional.introTouches) {
      s.intro.complete=true;s.moment=freshMoment();s.orbs="0";
      achievement(s,"foundation","最初の《存在》1が成立した。");
      return {ok:true,foundation:true,gain:"0"};
    }
    return {ok:true,intro:true,progress:s.intro.touches/CONFIG.provisional.introTouches};
  }
  if(isCompact(s)){
    const tx=executeCompact(s,c=>C.tap(c,rng));commitCompact(s,tx,now);
    sampleActualOrbs(s.telemetry,now,s.totalOrbs);
    return {ok:true,gain:fromLog(tx.result.gain).toString(),crit:tx.result.critical,combo:tx.c.combo,chain:tx.result.reflected};
  }
  const proj=setsunaProjection(s,null,now);proj.taps=Math.max(0,s.counters.taps-1);
  const hit=SETSUNA.tap(proj,now,rng);rememberSetsuna(s,proj);
  const factor=existenceMultiplier(s);
  let gain=hit.amount.mul(factor).mul(finalTap(s))
    .mul(engravingPlaytestFactor(s)).mul(engravingTapFactor(s))
    .add(production(s,now).mul(engravingTapSourceSeconds(s)));
  if(s.counters.taps%engravingRepeatEvery()===0)
    gain=gain.mul(1+engravingRepeatTaps(s));
  gain=engravingOrbAward(s,gain,rng);
  addOrbs(s,gain);
  sampleActualOrbs(s.telemetry,now,s.totalOrbs);
  return {ok:true,gain:gain.toString(),crit:hit.crit,combo:hit.combo,
    miracle:hit.miracle,chain:hit.chain,components:Object.fromEntries(
      Object.entries(hit.components||{}).map(([k,v])=>[k,A(v).mul(factor).mul(finalTap(s)).toString()]))};
}
function purchaseData(s,kind,id) {
  if(kind==="source"){
    const i=SOURCE_IDS.indexOf(id);if(i<0)throw Error("源IDが不正です");
    const cfg=CONFIG.provisional.source;
    return {level:s.sources[id].level,max:CONFIG.confirmed.sourceMaxLevel,
      base:A(cfg.baseCosts[i]),growth:cfg.costCurves?.[i]??cfg.costGrowth,
      milestones:CONFIG.confirmed.sourceMilestones};
  }
  const c=CONFIG.provisional.moment[id];
  if(!c)throw Error("刹那IDが不正です");
  return {level:s.moment[id],max:c.maxLevel,base:A(c.baseCost),growth:c.growth,
    // 刹那の節目は未定。NEXTを10固定へ置換しない。
    milestones:CONFIG.provisional.momentMilestones};
}
export function purchaseQuote(s,kind,id,mode=s.purchaseMode) {
  if(!modeSet.has(mode))throw Error("購入モードが不正です");
  const p=purchaseData(s,kind,id),remain=Math.max(0,p.max-p.level);
  if(kind==="source"&&!s.time.unlocked)return {count:0,cost:"0",enabled:false,reason:"未解放"};
  p.base=p.base.mul(engravingPurchaseFactor(s));
  let n=mode==="MAX"?maxAffordable(s.orbs,p.base,p.growth,p.level,Math.min(remain,MAX_LEVELS_PER_ACTION))
    :mode==="10"?maxAffordable(s.orbs,p.base,p.growth,p.level,Math.min(10,remain))
    :Math.min(1,remain);
  if(mode==="NEXT"){
    const next=p.milestones.find(x=>x>p.level);
    if(!next)return {count:0,cost:"0",enabled:false,reason:kind==="source"?"上限到達":"刹那の節目は？？？"};
    n=next-p.level;
  }
  if(!n)return {count:0,cost:remain?seriesCost(p.base,p.growth,p.level,1).toString():"0",enabled:false,reason:remain?"資源不足":"上限到達"};
  const cost=seriesCost(p.base,p.growth,p.level,n);
  const limited=mode==="MAX"&&n===MAX_LEVELS_PER_ACTION&&remain>MAX_LEVELS_PER_ACTION&&
    A(s.orbs).cmp(seriesCost(p.base,p.growth,p.level,MAX_LEVELS_PER_ACTION+1))>=0;
  return {count:n,cost:cost.toString(),enabled:s.intro.complete&&A(s.orbs).cmp(cost)>=0,
    limitReached:limited,reason:A(s.orbs).cmp(cost)>=0?"":"資源不足"};
}
// Returns whether the confirmed 90%-spend safeguard applies.
export function maxPurchaseRequiresConfirmation(wallet,quote,mode="MAX"){
  return mode==="MAX"&&!!quote?.enabled&&A(wallet).cmp(0)>0&&
    A(quote.cost).mul(10).cmp(A(wallet).mul(9))>=0;
}
export function buy(s,kind,id) {
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  const q=purchaseQuote(s,kind,id);
  if(!q.enabled)return {ok:false,reason:q.reason||"導入が未完了です"};
  spendOrbs(s,q.cost);
  if(kind==="source"){
    s.sources[id].level+=q.count;s.counters.sourcePurchases+=q.count;
    if(s.sources[id].level>=CONFIG.confirmed.sourceMaxLevel){
      recordSourceMax(s);
      if(earnSourceFinal(s,id))event(s,"源の固有最終効果を解放："+id);
    }
  } else {
    const wasZero=s.moment[id]===0;
    s.moment[id]+=q.count;
    // Focus starts charging only after its first purchase.
    if(id===MOMENT_IDS[4]&&wasZero)s.momentRuntime.lastManualActive=s.momentRuntime.activeSeconds||0;
    if(id===MOMENT_IDS[15]&&wasZero)s.momentRuntime.autoCredit=0;
  }
  recordRunPurchase(s,kind,id,q.count);
  return {ok:true,...q};
}
/** Explicit, user-triggered bulk buy. Buys affordable individual levels in chosen price
 * priority order, so the first cheapest line cannot absorb the entire wallet via MAX.
 * Capped to protect slow phones; another tap resumes the rest. Does not automate play. */
export function buyAll(s,kind,order="cheap",selectedIds=null) {
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  if(!s.engraving.owned.includes(BULK_ENGRAVING_ID))return {ok:false,reason:"一括解放の刻印が必要です"};
  if(!["cheap","grade","expensive","efficient","auto"].includes(order))return {ok:false,reason:"購入順が不正"};
  if(order==="efficient"&&!engravingAutoEfficient(s))
    return {ok:false,reason:"効率優先には自律最適化の刻印が必要です"};
  if(!["moment","source"].includes(kind)||!s.intro.complete)return {ok:false,reason:"購入対象がありません"};
  const available=kind==="source"?SOURCE_IDS:MOMENT_IDS;
  if(selectedIds!==null&&(!Array.isArray(selectedIds)||!selectedIds.length||
    new Set(selectedIds).size!==selectedIds.length||selectedIds.some(id=>!available.includes(id))))
    return {ok:false,reason:"一括購入の対象IDが不正です"};
  const ids=selectedIds===null?available:available.filter(id=>selectedIds.includes(id));
  const previousMode=s.purchaseMode;
  const before=A(s.orbs);
  let count=0,iterations=0;
  try {
    s.purchaseMode="1";
    for(;iterations<MAX_LEVELS_PER_ACTION;iterations++){
      const offers=[];
      for(const id of ids){
        const quote=purchaseQuote(s,kind,id,"1");
        if(quote.enabled)offers.push({id,cost:A(quote.cost)});
      }
      if(!offers.length)break;
      sortAffordablePurchaseOffers(s,kind,order,offers);
      const result=buy(s,kind,offers[0].id);
      if(!result.ok)break;
      count++;
    }
  } finally {s.purchaseMode=previousMode;}
  if(!count)return {ok:false,reason:"購入できる強化がありません"};
  const limitReached=iterations>=MAX_LEVELS_PER_ACTION&&ids.some(id=>purchaseQuote(s,kind,id,"1").enabled);
  return {ok:true,count,spent:before.sub(s.orbs).toString(),limitReached};
}
/** Non-mutating confirmation quote for U-10.
 * Same bounded engine and target list as the eventual purchase.
 * A single-user-click must re-quote after awaiting the dialog.
 */
export function quoteBuyAll(s,kind,order="cheap",selectedIds=null){
  const sample=clone(s),q=buyAll(sample,kind,order,selectedIds);
  return q.ok?{...q,remaining:sample.orbs,
    selectedIds:selectedIds===null?null:[...selectedIds]}:q;
}
// The first pass is complete only after all 30 Sources have individually
// reached Lv.1,000,000 at least once, including across Convergences.
// Source levels/plus from old saves are evidence, but missing history is never
// guessed. This function does not mutate the save or change production.
export function sourceCycleStatus(s){
  const already=Array.isArray(s.sourceCycle?.reached)?s.sourceCycle.reached:[];
  const reached=new Set(already.filter(id=>SOURCE_IDS.includes(id)));
  for(const id of SOURCE_IDS){
    const x=s.sources?.[id];
    if(x&&(x.level>=CONFIG.confirmed.sourceMaxLevel||x.plus>0))reached.add(id);
  }
  const reachedIds=SOURCE_IDS.filter(id=>reached.has(id));
  return {reached:reachedIds.length,remaining:SOURCE_IDS.length-reachedIds.length,
    total:SOURCE_IDS.length,unlocked:!!s.sourceCycle?.unlocked||reachedIds.length===SOURCE_IDS.length,
    reachedIds};
}
function recordSourceMax(s){
  const previous=!!s.sourceCycle?.unlocked;
  const status=sourceCycleStatus(s);
  s.sourceCycle={reached:status.reachedIds,unlocked:status.unlocked};
  if(!previous&&status.unlocked)event(s,"全30種類の源が一巡を達成した。");
}
export function sourceBreakthroughReady(s,id) {
  const x=s.sources?.[id];
  return !!(s.time.unlocked&&x&&x.level===CONFIG.confirmed.sourceMaxLevel&&x.plus<1000000);
}
export function breakthrough(s,id) {
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  if(!s.time.unlocked)return {ok:false,reason:"未解放"};
  const x=s.sources?.[id];
  if(!x)return {ok:false,reason:"源IDが不正です"};
  if(x.level!==CONFIG.confirmed.sourceMaxLevel)return {ok:false,reason:"Lv.1,000,000で限界突破"};
  if(x.plus>=1000000)return {ok:false,reason:"＋値の保存上限に到達しています"};
  // Each Source can now cycle individually. Preserve the all-30 achievement
  // and its evidence; it is no longer a prerequisite.
  recordSourceMax(s);
  earnSourceFinal(s,id);
  x.plus++;x.level=1;
  // Keep existing effects, cycle history and the existing linear PLUS multiplier.
  event(s,`${CONTENT.sources.find(x=>x.id===id).name} ＋${x.plus}：Lv.1から再び成長を始めた。`);
  return {ok:true,plus:x.plus,level:x.level};
}
export function convergenceQuote(s) {
  if(isCompact(s))return compactConvergenceQuote(s);
  const c=CONFIG.provisional.convergence;
  const priceFactor=ownsSourceFinal(s,"SOURCE_02")?.5:1;
  const cost=A(c.baseCost).mul(priceFactor).mul(engravingConvergenceCostFactor(s));
  const legacy=s.runOrbsEvidence!=="verified";
  // Legacy purchase history cannot be reconstructed; new confirmed gains alone
  // count until a verified new run. Never fall back to spendable wallet balance.
  const earned=s.runOrbsEarned??"0";
  const steps=maxAffordable(earned,cost,c.costGrowth,0,1000000000);
  const spent=seriesCost(cost,c.costGrowth,0,steps);
  const next=seriesCost(cost,c.costGrowth,0,steps+1);
  return {steps,reward:A(c.existencePerStep).mul(steps).mul(ownsSourceFinal(s,"SOURCE_01")?2:1).mul(engravingConvergenceRewardFactor(s)).toString(),
    nextRequired:next.toString(),nextRemaining:next.sub(earned).toString(),spent:spent.toString(),
    basis:"run-earned",historyVerified:!legacy,runOrbsEarned:s.runOrbsEarned??"0"};
}
// NEXT is measured within the current earned-orb step, never against the wallet
// for a verified run. Legacy saves keep an explicitly marked compatibility basis.
export function convergenceProgress(s){
  const q=convergenceQuote(s);
  const basis=A(s.runOrbsEarned??"0");
  const from=A(q.spent),until=A(q.nextRequired);
  const size=until.sub(from);
  const advanced=basis.sub(from);
  const raw=size.cmp(0)>0?advanced.mul(100).div(size).toNumber():100;
  return {...q,percent:Number.isFinite(raw)?Math.max(0,Math.min(100,raw)):0};
}
export function converge(s) {
  if(!s.intro.complete)return {ok:false,reason:"最初の存在は失えません"};
  checkTimeUnlock(s);
  const q=convergenceQuote(s);
  if(!q.steps)return {ok:false,reason:"収束に必要なオーブが不足しています"};
  if(isCompact(s)){const tx=executeCompact(s,c=>C.converge(c));if(!tx.result)return {ok:false,reason:"収束条件未達"};commitCompact(s,tx);return {ok:true,...q};}
  s.surplusExistence=add(s.surplusExistence,q.reward);
  s.totalExistenceEarned=add(s.totalExistenceEarned,q.reward);
  const retain=s.mode==="lab"&&s.engraving.active.includes("retain");
  const preserved=engravingRetainedLevels(s,s.moment.tap||0,s.sources.SOURCE_01.level);
  const nextMoment=retainedMap(s,"moment",engravingLevel(s,"ENG-29"),MOMENT_IDS);
  const nextSources=retainedMap(s,"source",engravingLevel(s,"ENG-25"),SOURCE_IDS);
  if(!retain){
    s.moment=freshMoment();
    Object.values(s.sources).forEach(x=>x.level=0);
    for(const [id,lv] of Object.entries(nextMoment))s.moment[id]=lv;
    for(const [id,lv] of Object.entries(nextSources))s.sources[id].level=lv;
    s.moment.tap=Math.max(s.moment.tap,preserved.tap);
    s.sources.SOURCE_01.level=Math.max(s.sources.SOURCE_01.level,preserved.source);
  }
  // Only purchases performed during the just-completed run count. Never roll
  // the inherited seed into a second successive convergence.
  s.engraving.runPurchases=freshRunPurchases();
  // 仮設定の全消費。源の+と能力はデータ保護のため維持し、正式保持規則と断定しない。
  spendOrbs(s,CONFIG.provisional.convergence.spend==="all"?s.orbs:q.spent);
  s.momentRuntime=freshMomentRuntime();
  s.convergenceCount++;
  // Every new run begins with a verified zero. Old unverified runs finish
  // without guessing historical earned totals or discarding old progress.
  s.runOrbsEarned="0";s.runOrbsEvidence="verified";
  recordConvergence(s.telemetry,{at:Date.now(),reward:q.reward,steps:q.steps});
  achievement(s,"convergence","最初の通常収束を観測した。");
  event(s,`収束：存在 +${A(q.reward).toNumber().toLocaleString("ja-JP",{maximumFractionDigits:6})}`);
  return {ok:true,...q};
}
export function setPurchaseMode(s,mode) {
  if(!modeSet.has(mode))return false;s.purchaseMode=mode;return true;
}
// Store only actually visited direction combinations, never infer past allocations.
function allocationKey(selected){return [...selected].sort((a,b)=>a-b).join(",");}
function rememberAllocation(t){
  if(t.allocationHistory===undefined)t.allocationHistory={};
  t.allocationHistory[allocationKey(t.selected)]=[...t.weights];
}
// Exact whole percentages for newly edited allocations; legacy values are kept
// untouched until an explicit direction/weight operation.
function quantizeAllocation(t){
  const rows=t.selected.map(i=>({i,value:t.weights[i],floor:Math.floor(t.weights[i])}));
  let left=100-rows.reduce((n,r)=>n+r.floor,0);
  rows.sort((a,b)=>(b.value-b.floor)-(a.value-a.floor)||a.i-b.i);
  for(const r of rows){if(left>0){r.floor++;left--;}}
  for(let i=0;i<6;i++)t.weights[i]=0;
  for(const r of rows)t.weights[r.i]=r.floor;
}
export function setDirection(s,index,on) {
  if(!Number.isInteger(index)||index<0||index>=s.time.revealedDirections)return {ok:false,reason:"まだ認識していない方向です"};
  const a=s.time.selected;
  if(on&&!a.includes(index)){
    if(a.length>=CONFIG.confirmed.maxDirections)return {ok:false,reason:"同時に選べる方向は3つまでです"};
    rememberAllocation(s.time);
    if(a.length===1){
      s.time.weights[a[0]]=50;
      a.push(index);s.time.weights[index]=50;
    }else{
      for(const i of a)s.time.weights[i]*=.9;
      a.push(index);s.time.weights[index]=10;
    }
  } else if(!on&&a.includes(index)){
    if(a.length===1)return {ok:false,reason:"少なくとも1方向を残してください"};
    rememberAllocation(s.time);
    s.time.selected=a.filter(x=>x!==index);s.time.weights[index]=0;
  }else return {ok:true};
  const saved=s.time.allocationHistory[allocationKey(s.time.selected)];
  if(saved)s.time.weights=[...saved];
  else{normalizeWeights(s);quantizeAllocation(s.time);}
  rememberAllocation(s.time);
  return {ok:true};
}
export function normalizeWeights(s) {
  const selected=s.time.selected;
  const sum=selected.reduce((v,i)=>v+s.time.weights[i],0);
  for(let i=0;i<6;i++)s.time.weights[i]=selected.includes(i)?(sum>0?s.time.weights[i]/sum*100:100/selected.length):0;
}
export function setWeight(s,index,value){
  if(!s.time.selected.includes(index)||!Number.isFinite(value)||value<0||value>100)return false;
  value=Math.round(value);
  const others=s.time.selected.filter(i=>i!==index);
  if(!others.length){s.time.weights[index]=100;rememberAllocation(s.time);return true;}
  const total=others.reduce((a,i)=>a+s.time.weights[i],0),left=100-value;
  // Distribute the remaining integer percentage, including recovery from a 100/0 allocation.
  const rows=others.map(i=>({i,value:left*(total>0?s.time.weights[i]/total:1/others.length)}));
  let extra=left-rows.reduce((n,r)=>n+Math.floor(r.value),0);
  rows.sort((a,b)=>(b.value-Math.floor(b.value))-(a.value-Math.floor(a.value))||a.i-b.i);
  for(const r of rows){s.time.weights[r.i]=Math.floor(r.value)+(extra>0?1:0);if(extra>0)extra--;}
  s.time.weights[index]=value;
  rememberAllocation(s.time);return true;
}
export function residueDistribution(s) {
  return growthWeights(s.time,CONTENT.concepts);
}
export function rollResidue(s,rng=Math.random) {
  const dist=residueDistribution(s);
  if(!dist)return {ok:false,reason:"この配分の確率表は？？？"};
  let r=rng(),pick=dist.at(-1).id;
  for(const x of dist){r-=x.prob;if(r<0){pick=x.id;break;}}
  if(pick==="common"){
    s.time.common++;
    if(s.time.common>=100)convertCommon(s,rng);
  }else {
    const first=!s.time.growth?.totals?.[pick]&&!s.time.concepts[pick];
    addTimeResidue(s.time,CONTENT.concepts.find(c=>c.id===pick),1,CONTENT.concepts);
    if(first)event(s,"？？？の残滓が発見されました。同じものが集まると、何かが起こるようです。");
  }
  return {ok:true,id:pick};
}
export function formConcept(s,id) {
  const c=CONTENT.concepts.find(x=>x.id===id);
  if(!c)return {ok:false,reason:"概念IDが不正です"};
  const old=s.time.concepts[id]||0,next=old+1;
  const cost=conceptLevelCost(next);
  if(cost===null)return {ok:false,reason:"概念Lvは100が上限です"};
  if(!old&&c.principles.some(p=>CONTENT.principles.indexOf(p)>=s.time.revealedDirections))
    return {ok:false,reason:"概念の形成には該当方向の解放が必要です"};
  if((s.time.residues[id]||0)<cost)return {ok:false,reason:`残滓が不足しています（必要 ${cost}個）`};
  s.time.residues[id]-=cost;s.time.concepts[id]=next;
  if(!old)event(s,`《${c.name}》を認識した。Lv.1の効果が発現した。`);
  else event(s,`《${c.name}》がLv.${next}になった。`);
  return {ok:true,level:next,cost};
}
export function formConceptMax(s,id) {
  let count=0;
  while(count<100){
    const result=formConcept(s,id);
    if(!result.ok)break;
    count++;
  }
  return count?{ok:true,count,level:s.time.concepts[id]}:{ok:false,reason:"現在の残滓では強化できません"};
}
export function conceptEffect(s,id) {
  const c=CONTENT.concepts.find(x=>x.id===id),rule=TIME_EFFECTS[id];
  if(!c||!rule)return null;
  const native=growthEffect(s,c);
  if(native && s.time.growth?.totals?.[id])
    return {level:s.time.concepts[id]||0,bonus:native.bonus,rule:{type:native.type,max:native.max},
      active:native.active,recognized:native.recognized,progress:native.progress,stage:native.stage};
  const level=s.time.concepts[id]||0,bonus=Math.min(rule.max,level*rule.perLevel);
  return {level,bonus,rule,active:level>0&&conceptActive(s,c)};
}
function miracleTarget(s) {
  const lv=Object.entries(s.time.concepts).filter(([,v])=>v>0).map(([id])=>CONTENT.concepts.find(c=>c.id===id)).filter(Boolean);
  const singles=lv.filter(c=>c.principles.length===1).length;
  const doubles=lv.filter(c=>c.principles.length===2).length;
  const triples=lv.filter(c=>c.principles.length===3).length;
  const thresholds=[singles>=1,doubles>=1,triples>=1,triples>=2,triples>=5];
  return s.time.revealedDirections<6 && thresholds[s.time.revealedDirections-1];
}
export function tryDirectionMiracle(s,elapsed,rng=Math.random) {
  if(!s.time.unlocked||!miracleTarget(s)||!(elapsed>0))return false;
  const probability=1-Math.exp(-elapsed/300);
  if(rng()>=probability)return false;
  const next=s.time.revealedDirections++;
  if(!Array.isArray(s.time.miracles))s.time.miracles=[];
  s.time.miracles.push(next);
  resolveRecognitions(s.time,CONTENT.concepts);
  event(s,`《奇跡》：${CONTENT.principles[next]}を認識した。配分できる方向が増えた。`);
  return true;
}
export function convertCommon(s,rng=Math.random) {
  if(s.time.common<100)return {ok:false,reason:"共通の？？？が100個必要です"};
  // Equal weighting/manual trigger are configurable trial choices, NOT approved game balance.
  const id=CONCEPT_IDS[Math.min(76,Math.floor(rng()*77))];
  s.time.common-=100;
  addTimeResidue(s.time,CONTENT.concepts.find(c=>c.id===id),1,CONTENT.concepts);
  s.time.growth.converted=(BigInt(s.time.growth.converted)+1n).toString();
  s.counters.conversions=Math.min(Number.MAX_SAFE_INTEGER,s.counters.conversions+1);
  event(s,"形になれなかった？？？から、ひとつの残滓が生まれた。");
  return {ok:true,id};
}
export function checkUniverse(s) {
  if(s.time.eventHappened)return false;
  if(s.time.revealedDirections===6&&s.time.worldSeconds>=CONFIG.confirmed.worldGoalSeconds){
    s.time.eventHappened=true;s.universe.unlocked=true;
    event(s,"《無の終焉》：増え続けた存在が干渉し、世界に初めて物質が誕生した。");
    return true;
  }
  return false;
}
export function createPlanet(s,now=Date.now()) {
  if(!s.universe.unlocked)return {ok:false,reason:"宇宙はまだ解放されていません"};
  if(s.universe.planets.length>=s.universe.maxPlanets)return {ok:false,reason:"同時生成数の上限です"};
  const id="PLANET_"+s.universe.nextPlanetId++;
  const stats=Object.fromEntries(STAT_IDS.filter(x=>x!=="age").map(x=>[x,"0"]));
  stats.mass="10";
  const planet={id,bornAt:now,stats,observed:[],pendingResources:{},receiptMode:null,core:makeCoreState(),evidence:{}};
  s.universe.planets.push(planet);s.universe.selectedPlanetId=id;
  event(s,"ひとつの惑星が形を持ち始めた。数値の意味は、まだ分からない。",now);
  return {ok:true,id};
}
export function planet(s,id=s.universe.selectedPlanetId) {
  return s.universe.planets.find(p=>p.id===id)||null;
}
export function ageSeconds(p,now=Date.now()) {return Math.max(0,(now-p.bornAt)/1000);}
export function trialEnabled(s) {return s.mode==="lab"&&s.trial?.enabled===true;}
export function setTrialEnabled(s,enabled) {
  if(s.mode!=="lab")return {ok:false,reason:"別セーブの検証モードでのみ変更できます"};
  s.trial={enabled:!!enabled};event(s,`【検証】未決定効果の候補を${s.trial.enabled?"有効":"停止"}にした。`);
  return {ok:true,enabled:s.trial.enabled};
}
export function invest(s,id,count=1) {
  if(!RESOURCE_IDS.includes(id))return {ok:false,reason:"資源IDが不正です"};
  const p=planet(s);if(!p)return {ok:false,reason:"先に惑星を生成してください"};
  if(!Number.isSafeInteger(count)||count<1||count>10000)return {ok:false,reason:"投入数は1〜10,000個です"};
  if(A(s.universe.resources[id]||0).cmp(count)<0)return {ok:false,reason:"所持数が不足しています"};
  const rule=UNIVERSE_RESOURCE_RULES[id],delta=investmentDelta(id,count);
  if(!rule||!delta)return {ok:false,reason:"資源効果が定義されていません"};
  s.universe.resources[id]=sub(s.universe.resources[id],count);
  const basic=A(delta.mass);
  p.stats.mass=add(p.stats.mass,basic);
  let special=delta.effects,trialSpecial=null;
  if(trialEnabled(s)){
    // Preserve the original sandbox comparison in addition to the adopted stats.
    const resource=CONTENT.resources.find(x=>x.id===id),proposal=resourcePrototype(resource);
    if(proposal){
      special={...special,[proposal.stat]:proposal.perUnit*count};
      if(proposal.stat2)special[proposal.stat2]=proposal.perUnit*count/2;
      trialSpecial={stat:proposal.stat,added:String(proposal.perUnit*count)};
    }
  }
  for(const [key,value] of Object.entries(special)){
    const current=A(p.stats[key]||0).toNumber();
    const cap=key==="stability"?90:Number.POSITIVE_INFINITY;
    p.stats[key]=str(Math.min(cap,current+value));
  }
  if(!p.evidence||typeof p.evidence!=="object")p.evidence={};
  p.evidence.investments=(p.evidence.investments||0)+1;
  if(!p.evidence.investmentsByResource)p.evidence.investmentsByResource={};
  p.evidence.investmentsByResource[id]=add(p.evidence.investmentsByResource[id]||0,count);
  if(special.temperature>0||special.energy>0){
    if(addKnowledge(s.universe,"heat",10))event(s,"熱の循環という現象を理解した。");
  }
  if(special.pressure>0){
    if(addKnowledge(s.universe,"pressure",10))event(s,"惑星内部の圧力を理解した。");
  }
  if((p.evidence.naturalTicks||0)>0&&!p.observed.includes("mass")){
    p.observed.push("mass");event(s,"質量：自然成長と資源投入による増加を認識した。");
  }
  return {ok:true,massAdded:basic.toString(),effects:special,trialSpecial};
}
export function distributeResources(total,ids,rng=Math.random) {
  const result={};
  if(!ids.length)return result;
  const amount=A(total);
  const n=amount.toNumber();
  if(n<=10000 && Number.isFinite(n)) {
    for(let i=0;i<Math.floor(n);i++){
      const id=ids[Math.min(ids.length-1,Math.floor(rng()*ids.length))];
      result[id]=add(result[id]||0,1);
    }
  } else {
    // Technical aggregate approximation for large draws, disclosed in test mode.
    const share=amount.div(ids.length);
    ids.forEach(id=>result[id]=share.toString());
  }
  return result;
}
// Weighted lab draws can only pick already eligible resources. The proposal
// never grants a locked rank, creates synthesis, or adds a hidden pity system.
export function distributeTrialResources(total,resources,stats,rng=Math.random) {
  if(!resources.length)return {};
  const weights=trialResourceWeights(resources,stats);
  const sum=weights.reduce((a,b)=>a+b,0);
  if(!(sum>0))return {};
  const shares=weights.map(w=>w/sum);
  const amount=A(total),n=amount.toNumber(),result={};
  if(Number.isFinite(n)&&n>=0&&n<=10000){
    for(let i=0;i<Math.floor(n);i++){
      let a=Math.max(0,Math.min(.999999999999,Number(rng()))),pick=resources.at(-1).id;
      for(let j=0;j<shares.length;j++){a-=shares[j];if(a<0){pick=resources[j].id;break;}}
      result[pick]=add(result[pick]||"0",1);
    }
  }else{
    for(let i=0;i<resources.length;i++)result[resources[i].id]=amount.mul(shares[i]).toString();
  }
  return result;
}
function receive(s,bag) {
  for(const [id,v] of Object.entries(bag)){
    s.universe.resources[id]=add(s.universe.resources[id]||0,v);
    if(!s.universe.discoveredResources.includes(id))s.universe.discoveredResources.push(id);
  }
}
export function labCollapse(s,id=s.universe.selectedPlanetId,rng=Math.random) {
  if(s.mode!=="lab")return {ok:false,reason:unknown};
  const p=planet(s,id);if(!p)return {ok:false,reason:"惑星がありません"};
  if(!["A","B"].includes(s.universe.receiptMode))return {ok:false,reason:"検証用の受取方式 A / B を選んでください"};
  const ids=CONTENT.resources.filter(r=>s.universe.unlockedRanks.includes(r.rank)).map(x=>x.id);
  const units=Math.min(100000,Math.floor(A(p.stats.pressure).toNumber()/CONFIG.lab.pressureUnit));
  const reward=A(p.stats.mass).mul(A(1.1).pow(units));
  // Experimental full collapse only. Stability retention is NOT guessed/applied.
  const bag=trialEnabled(s)?distributeTrialResources(reward,CONTENT.resources.filter(r=>s.universe.unlockedRanks.includes(r.rank)),p.stats,rng):distributeResources(reward,ids,rng);
  if(s.universe.receiptMode==="A")receive(s,p.pendingResources);
  receive(s,bag);
  s.universe.planets=s.universe.planets.filter(x=>x.id!==id);
  s.universe.selectedPlanetId=s.universe.planets[0]?.id||null;
  s.universe.collapseCount++;
  s.universe.maxPlanets=Math.max(s.universe.maxPlanets,2);
  achievement(s,"planetRuin","《惑星の破滅》：最初の崩壊を観測した。2つの惑星を生成できる。");
  event(s,"【検証】惑星が崩壊し、資源を受け取った。残留処理は未決定のため未適用。");
  return {ok:true,reward:reward.toString(),bag};
}
export function stabilityPreview(value,percent) {
  if(!Number.isFinite(percent)||percent<0||percent>100)return null;
  return A(value).mul(percent/100).toString();
}
export function confirmedResourceBag(total,stats,rng=Math.random) {
  const entries=eligibleResourceWeights(CONTENT.resources,stats);
  if(!entries.length)return {};
  const n=A(total).toNumber();
  const bag={};
  if(Number.isFinite(n)&&n<=10000){
    const whole=Math.floor(n);
    for(let k=0;k<whole;k++){
      const id=pickWeightedResource(entries,rng);
      if(id)bag[id]=add(bag[id]||0,1);
    }
    if(n-whole>rng()){
      const id=pickWeightedResource(entries,rng);if(id)bag[id]=add(bag[id]||0,1);
    }
  }else{
    const weights=entries.reduce((a,x)=>a+x.weight,0);
    // Large-number arithmetic uses expected distribution rather than O(N)
    // independent draws; this is approximate and must be balance-tested.
    for(const item of entries)bag[item.id]=A(total).mul(item.weight/weights).toString();
  }
  return bag;
}
export function collapsePlanet(s,id=s.universe.selectedPlanetId,rng=Math.random,now=Date.now()) {
  const p=planet(s,id);if(!p)return {ok:false,reason:"対象惑星は既に存在しません"};
  const reward=A(p.stats.mass).mul(2*collapsePressureFactor(p.stats.pressure));
  const bag=confirmedResourceBag(reward,p.stats,rng);
  // A planet is deleted after award. Replays cannot award the same planet twice.
  s.universe.planets=s.universe.planets.filter(x=>x.id!==id);
  stopTransfersForPlanet(s,id);
  receive(s,bag);
  s.universe.selectedPlanetId=s.universe.planets[0]?.id||null;
  s.universe.collapseCount++;
  if(addKnowledge(s.universe,"collapse",10))event(s,"惑星の崩壊法則を理解した。");
  s.universe.maxPlanets=Math.max(s.universe.maxPlanets,s.universe.collapseCount>=100?10:s.universe.collapseCount>=20?5:s.universe.collapseCount>=5?3:2);
  achievement(s,"planetRuin","《惑星の破滅》：最初の崩壊を観測した。2惑星の生成が解放された。");
  event(s,`惑星${id}が崩壊し、${Object.keys(bag).length}種の資源を受け取った。`,now);
  return {ok:true,bag,reward:reward.toString()};
}
// Planetary interference uses stable planet IDs and a single affordability check.
// The caller only renders the controls; balances are never calculated in the DOM.
function spendResourcePlan(s,plan){
  for(const row of plan.items)s.universe.resources[row.id]=sub(s.universe.resources[row.id]||0,row.count);
}
function selectedPlanetPair(s,firstId,secondId){
  if(!firstId||!secondId||firstId===secondId)return {ok:false,reason:"生存中の異なる2惑星を選んでください"};
  const first=planet(s,firstId),second=planet(s,secondId);
  if(!first||!second)return {ok:false,reason:"対象惑星は終了しています"};
  return {ok:true,first,second};
}
function interferenceReady(s,id){
  if(!s.universe.unlocked)return {ok:false,reason:"《宇宙》が未解放です"};
  if(!interferenceKnowledgeReady(s.universe,INTERFERENCE_RULES[id].knowledge))
    return {ok:false,reason:"対応する現象の理解度100が必要です"};
  return {ok:true};
}
export function interferenceQuote(s,type,firstId,secondId,now=Date.now()){
  if(!INTERFERENCE_RULES[type])return {ok:false,reason:"干渉の種類が不正です"};
  const ready=interferenceReady(s,type);
  if(!ready.ok)return ready;
  const data=s.universe.interference;
  const pair=type==="collision"||type==="transfer"?
    selectedPlanetPair(s,firstId,secondId):{ok:!!planet(s,firstId),first:planet(s,firstId),reason:"対象惑星が見つかりません"};
  if(!pair.ok)return pair;
  let price,plan,rule=INTERFERENCE_RULES[type];
  if(type==="collision"){
    if(pair.first.core?.formed||pair.first.core?.started||pair.second.core?.formed||pair.second.core?.started)
      return {ok:false,reason:"コア形成中または完成済みの惑星は衝突できません"};
    if(data.transfers.some(t=>[firstId,secondId].includes(t.from)||[firstId,secondId].includes(t.to)))
      return {ok:false,reason:"成長移転中の惑星は衝突できません"};
    price=rule.cost;
  } else if(type==="transfer"){
    if(data.transfers.some(t=>[firstId,secondId].includes(t.from)||[firstId,secondId].includes(t.to)))
      return {ok:false,reason:"移転に参加中の惑星は別の移転を開始できません"};
    price=rule.cost;
  } else if(type==="induce"){
    if(s.universe.collapseCount<rule.requiredCollapses)
      return {ok:false,reason:"最終崩壊を累計10回観測してください"};
    if(!Number.isFinite(now)||now-data.lastInduceAt<rule.cooldownMs)
      return {ok:false,reason:"誘発崩壊の待機中です"};
    price=induceResourceCost(pair.first.stats.mass).toString();
  } else if(type==="stabilize"){
    if(A(pair.first.stats.stability||0).cmp(rule.maxStability)>=0)
      return {ok:false,reason:"惑星の安定は最大90%です"};
    if((data.stabilizeCooldowns[firstId]||0)>0)
      return {ok:false,reason:"この惑星の安定化は待機中です"};
    price=rule.cost;
  }
  plan=resourceSpendPlan(s.universe.resources,price,type==="stabilize"?STABILIZING_RESOURCES:R1_RESOURCE_IDS);
  return plan.ok?{ok:true,type,firstId,secondId:secondId||null,price,plan}:
    {ok:false,reason:plan.reason,price};
}
function stopTransfersForPlanet(s,id){
  s.universe.interference.transfers=s.universe.interference.transfers.filter(t=>t.from!==id&&t.to!==id);
  delete s.universe.interference.stabilizeCooldowns[id];
}
export function collidePlanets(s,firstId,secondId,now=Date.now()){
  const q=interferenceQuote(s,"collision",firstId,secondId,now);
  if(!q.ok)return q;
  const first=planet(s,firstId),second=planet(s,secondId);
  const ma=A(first.stats.mass),mb=A(second.stats.mass),total=ma.add(mb);
  const stats=Object.fromEntries(STAT_IDS.filter(id=>id!=="age").map(id=>{
    if(id==="mass")return [id,total.mul(.8).toString()];
    const value=total.cmp(0)>0?
      A(first.stats[id]).mul(ma).add(A(second.stats[id]).mul(mb)).div(total):A(0);
    return [id,(id==="stability"&&value.cmp(90)>0?A(90):value).toString()];
  }));
  const id="PLANET_"+s.universe.nextPlanetId++;
  spendResourcePlan(s,q.plan);
  stopTransfersForPlanet(s,firstId);stopTransfersForPlanet(s,secondId);
  s.universe.planets=s.universe.planets.filter(p=>p.id!==firstId&&p.id!==secondId);
  s.universe.planets.push({id,bornAt:now,stats,observed:[],pendingResources:{},receiptMode:null,core:makeCoreState(),evidence:{}});
  s.universe.selectedPlanetId=id;
  addKnowledge(s.universe,"collision",10);
  event(s,`惑星${firstId}と${secondId}が衝突。新しい惑星${id}が形成された。`,now);
  return {ok:true,id,cost:q.price};
}
export function transferPlanetGrowth(s,fromId,toId,now=Date.now()){
  const q=interferenceQuote(s,"transfer",fromId,toId,now);
  if(!q.ok)return q;
  const data=s.universe.interference;
  spendResourcePlan(s,q.plan);
  const id="TRANSFER_"+data.nextTransferId++;
  data.transfers.push({id,from:fromId,to:toId,remainingSeconds:INTERFERENCE_RULES.transfer.durationSeconds});
  event(s,`成長移転を開始：${fromId}の質量自然成長を10分間止め、50%相当を${toId}へ送る。`,now);
  return {ok:true,id,cost:q.price};
}
export function inducePlanetCollapse(s,id,now=Date.now(),rng=Math.random){
  const q=interferenceQuote(s,"induce",id,null,now);
  if(!q.ok)return q;
  const out=collapsePlanet(s,id,rng,now);
  if(!out.ok)return out;
  spendResourcePlan(s,q.plan);
  s.universe.interference.lastInduceAt=now;
  event(s,`崩壊干渉：R1資源${q.price}を消費した。`,now);
  return {ok:true,...out,cost:q.price};
}
export function stabilizePlanet(s,id,now=Date.now()){
  const q=interferenceQuote(s,"stabilize",id,null,now);
  if(!q.ok)return q;
  const p=planet(s,id);
  const next=A(p.stats.stability||0).add(INTERFERENCE_RULES.stabilize.stabilityGain);
  spendResourcePlan(s,q.plan);
  p.stats.stability=(next.cmp(INTERFERENCE_RULES.stabilize.maxStability)>0?
    A(INTERFERENCE_RULES.stabilize.maxStability):next).toString();
  s.universe.interference.stabilizeCooldowns[id]=INTERFERENCE_RULES.stabilize.cooldownMs/1000;
  addKnowledge(s.universe,"stability",10);
  event(s,`惑星${id}を安定化した。安定 ${p.stats.stability}% 。`,now);
  return {ok:true,id,cost:q.price,stability:p.stats.stability};
}
export function startCore(s,id=s.universe.selectedPlanetId) {
  const p=planet(s,id),q=coreRequirements(p,s.universe);
  if(!q.ok)return q;
  if(A(s.universe.resources.UR6_01||0).cmp(1)<0)return {ok:false,reason:"R6資源が1個必要です"};
  s.universe.resources.UR6_01=sub(s.universe.resources.UR6_01,1);
  p.core=makeCoreState(p.core);p.core.started=true;
  event(s,"惑星コアの形成を開始した。熱と圧力の均衡が変わると形成は停止する。");
  return {ok:true};
}
export function toggleAutoPlanet(s) {
  if(!autoPlanetAvailable(s.universe))return {ok:false,reason:"累計崩壊20回・5枠・崩壊現象の理解度100が必要です"};
  s.universe.autoGenerate=!s.universe.autoGenerate;
  if(!s.universe.autoGenerate)s.universe.autoAccumulator=0;
  event(s,s.universe.autoGenerate?"惑星の自動生成を有効にした。":"惑星の自動生成を停止した。");
  return {ok:true,enabled:s.universe.autoGenerate};
}
export function setAutoPlanetReserve(s,units) {
  if(!Number.isSafeInteger(units)||units<0||units>1000000)return {ok:false,reason:"最低保有量は0〜1,000,000です"};
  s.universe.autoReserve=units;
  return {ok:true};
}
function autoPlanetOnce(s,now) {
  const u=s.universe;
  if(u.planets.length>=u.maxPlanets)return false;
  const reserve=u.autoReserve||0;
  let need=A(100);const transactions=[];
  for(const r of CONTENT.resources.filter(x=>x.rank===1)){
    const current=A(u.resources[r.id]||0);
    const available=current.sub(reserve);
    if(available.cmp(0)<=0)continue;
    const amount=available.cmp(need)>=0?need:available;
    transactions.push([r.id,amount.toString()]);
    need=need.sub(amount);
    if(need.cmp(0)<=0)break;
  }
  if(need.cmp(0)>0)return false;
  const p=createPlanet(s,now);if(!p.ok)return false;
  for(const [id,value] of transactions)u.resources[id]=sub(u.resources[id],value);
  event(s,"資源を用いて惑星が自律生成された。",now);
  return true;
}
// One-time purchases and reusable equipment are distinct. Existing four-node
// lab experiments stay in engraving.active but do not count as owned engravings.
export function buyEngraving(s,id) {
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  const q=engravingPurchaseQuote(s,id);
  if(!q.ok)return q;
  if(A(s.surplusExistence).cmp(q.price)<0)return {ok:false,reason:"余剰存在が不足しています"};
  s.surplusExistence=sub(s.surplusExistence,q.price);
  s.engraving.owned.push(id);
  s.engraving.levels??={};s.engraving.levels[id]=1;
  event(s,`${ENGRAVING_EFFECTS[id]?.name||"刻印"}を取得した。`);
  return {ok:true,id,price:q.price};
}
export function buyEngravingTrialUpgrade(s,id){
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  const q=engravingTrialUpgradeQuote(s,id);
  if(!q.ok)return q;
  s.surplusExistence=sub(s.surplusExistence,q.price);
  s.engraving.trialLevels??={};
  s.engraving.trialLevels[id]=q.next;
  // New successful payments prove only new investment; they do NOT infer old
  // pre-migration levels from ownership or historical trial purchase counts.
  // An older unverified engraving first gains a verified Lv.1 here.
  if(s.engraving.levels[id]===undefined)s.engraving.levels[id]=1;
  else s.engraving.levels[id]++;
  event(s,`${ENGRAVING_EFFECTS[id]?.name||"刻印"}がLv.${s.engraving.levels[id]}になった。`);
  return {ok:true,id,price:q.price,extraLevel:q.next};
}
// Historical equipped/draft arrays remain in saves verbatim. They no longer
// govern effects; editing and re-equipping are deliberately unavailable.
export function beginEngraving(){return {ok:false,reason:"刻印の装備切替は廃止されました"};}
export function toggleDraft(){return {ok:false,reason:"刻印の装備切替は廃止されました"};}
export function engravingQuote(){return {added:[],removed:[],slots:0,cost:"0",legacyOnly:true};}
export function confirmEngraving(){return {ok:false,reason:"刻印の装備切替は廃止されました"};}
export function cancelEngraving(){return {ok:false,reason:"刻印の装備切替は廃止されました"};}
/** Global pause leaves per-feature options, fractional credits and purchase history intact. */
export function configureAutomationMaster(s,enabled){
  if(isCompact(s))return configureCompact(s,"master",enabled);
  if(typeof enabled!=="boolean")return {ok:false,reason:"全体ON/OFFの指定が不正です"};
  s.settings.automationEnabled=enabled;
  return {ok:true,enabled};
}
export function configureEngravingAutoBuy(s,{enabled,priority,mode,minReserve}={}){
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  const e=s.engraving,old=e.autoEngraving;
  if(engravingLevel(s,AUTOMATIC_ENGRAVING_ID)<1)return {ok:false,reason:"刻印自律の刻印が必要です"};
  const next={...old};
  if(enabled!==undefined){
    if(typeof enabled!=="boolean")return {ok:false,reason:"ON/OFFが不正です"};
    next.enabled=enabled;
  }
  if(priority!==undefined){
    if(!ENGRAVE_ORDER.includes(priority)&&priority!=="expensive")return {ok:false,reason:"刻印の購入優先が不正です"};
    next.priority=priority==="expensive"?"grade":priority;
  }
  if(mode!==undefined){
    if(!ENGRAVE_MODES.includes(mode))return {ok:false,reason:"刻印購入方式が不正です"};
    next.mode=mode;
  }
  if(minReserve!==undefined){
    try{
      if(typeof minReserve!=="string"||!/^(?:\d+)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(minReserve)||
         A(minReserve).cmp(0)<0||A(minReserve).cmp("1e100")>0)
        return {ok:false,reason:"保留存在の値が不正です"};
      next.minReserve=A(minReserve).toString();
    }catch{return {ok:false,reason:"保留存在の値が不正です"};}
  }
  if(next.enabled===false)next.credit=0;
  Object.assign(old,next);
  return {ok:true};
}
export function savePurchasePreset(s,slot){
  if(!s.engraving.owned.includes(PRESET_ENGRAVING_ID))return {ok:false,reason:"周回設計の刻印が必要です"};
  if(!Number.isInteger(slot)||slot<0||slot>=3)return {ok:false,reason:"プリセット番号が不正です"};
  const sys=s.engraving.presetSystem;
  sys.presets[slot]=snapshotPreset(s);
  sys.activePreset=slot;
  return {ok:true};
}
export function applyPurchasePreset(s,slot){
  if(!s.engraving.owned.includes(PRESET_ENGRAVING_ID))return {ok:false,reason:"周回設計の刻印が必要です"};
  if(!Number.isInteger(slot)||slot<0||slot>=3)return {ok:false,reason:"プリセット番号が不正です"};
  const sys=s.engraving.presetSystem,preset=sys.presets[slot];
  if(!preset)return {ok:false,reason:"未保存のプリセットです"};
  if((preset.moment.priority==="efficient"||preset.source.priority==="efficient")&&!engravingAutoEfficient(s))
    return {ok:false,reason:"効率優先には自律最適化が必要です"};
  for(const kind of ["moment","source"]){
    const cfg=s.engraving.autoBuy[kind];
    cfg.priority=preset[kind].priority;
    cfg.intervalSeconds=preset[kind].intervalSeconds;
  }
  sys.plan=structuredClone(preset.plan);
  sys.activePreset=slot;
  return {ok:true};
}
export function editPurchasePlan(s,kind,id,{targetLevel,excluded}={}){
  if(!s.engraving.owned.includes(PRESET_ENGRAVING_ID))return {ok:false,reason:"周回設計の刻印が必要です"};
  const ids=kind==="moment"?MOMENT_IDS:kind==="source"?SOURCE_IDS:null;
  if(!ids||!ids.includes(id))return {ok:false,reason:"強化対象が不正です"};
  if(targetLevel!==undefined&&(!Number.isSafeInteger(targetLevel)||targetLevel<0||targetLevel>1000000))
    return {ok:false,reason:"目標レベルが不正です"};
  if(excluded!==undefined&&typeof excluded!=="boolean")return {ok:false,reason:"購入対象の指定が不正です"};
  const plan=s.engraving.presetSystem.plan[kind];
  if(targetLevel!==undefined){
    if(targetLevel===0)delete plan.targets[id];else plan.targets[id]=targetLevel;
  }
  if(excluded!==undefined){
    plan.excluded=excluded?[...new Set([...plan.excluded,id])]:plan.excluded.filter(x=>x!==id);
  }
  return {ok:true};
}
export function configureAutoPurchase(s,kind,{enabled,priority,intervalSeconds}={}){
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  if(!["moment","source"].includes(kind))return {ok:false,reason:"購入対象が不正です"};
  const a=s.engraving.autoBuy?.[kind];if(!a)return {ok:false,reason:"自動購入設定がありません"};
  const next={...a};
  if(enabled!==undefined){
    if(typeof enabled!=="boolean")return {ok:false,reason:"ON/OFFが不正です"};
    if(enabled && (kind==="moment"?engravingAutoMomentRate(s):engravingAutoSourceRate(s))<=0)
      return {ok:false,reason:"対応する刻印が必要です"};
    next.enabled=enabled;
  }
  if(priority!==undefined){
    if(!["auto","cheap","grade","expensive","efficient"].includes(priority))
      return {ok:false,reason:"優先順が不正です"};
    if(priority==="efficient"&&!engravingAutoEfficient(s))
      return {ok:false,reason:"自律最適化の刻印が必要です"};
    next.priority=priority==="expensive"?"grade":priority;
  }
  if(intervalSeconds!==undefined){
    if(!Number.isSafeInteger(intervalSeconds)||intervalSeconds<1||intervalSeconds>60)
      return {ok:false,reason:"購入間隔はゲーム内1〜60秒です"};
    next.intervalSeconds=intervalSeconds;
  }
  Object.assign(a,next);
  if(enabled===false){
    const key=kind==="moment"?"autoMomentWait":"autoSourceWait";
    s.engraving.runtime[key]=0;
  }
  return {ok:true,...next};
}
export function configureAutoConvergence(s,{enabled,minReward,minSteps,mode,intervalSeconds,intervalMinutes,targetRunOrbs}={},now=Date.now()) {
  if(isCompact(s))return {ok:false,reason:"新経済版の操作を使用してください"};
  const a=s.engraving.autoConverge,next={...a};
  if(minReward!==undefined){
    if(!validRewardThreshold(minReward))return {ok:false,reason:"報酬閾値は0.025以上で指定してください"};
    next.minReward=str(minReward);
  }
  if(minSteps!==undefined){
    if(!Number.isSafeInteger(minSteps)||minSteps<1||minSteps>100)
      return {ok:false,reason:"必要段階は1〜100です"};
    if(minSteps>1&&!engravingConvergenceControl(s))
      return {ok:false,reason:"循環制御の刻印が必要です"};
    next.minSteps=minSteps;
  }
  if(mode!==undefined){
    if(!["ready","seconds","minutes","earned"].includes(mode))
      return {ok:false,reason:"自動収束の方式が不正です"};
    next.mode=mode;
  }
  if(intervalSeconds!==undefined){
    if(!Number.isSafeInteger(intervalSeconds)||intervalSeconds<60||intervalSeconds>3600)
      return {ok:false,reason:"自動収束の秒間隔は60〜3,600秒です"};
    next.intervalSeconds=intervalSeconds;
  }
  if(intervalMinutes!==undefined){
    if(!Number.isSafeInteger(intervalMinutes)||intervalMinutes<1||intervalMinutes>240)
      return {ok:false,reason:"自動収束の分間隔は1〜240分です"};
    next.intervalMinutes=intervalMinutes;
  }
  if(targetRunOrbs!==undefined){
    try{
      if(typeof targetRunOrbs!=="string"||!/^\d+(?:\.\d+)?(?:e\+?\d+)?$/i.test(targetRunOrbs)||
         A(targetRunOrbs).cmp(0)<=0||A(targetRunOrbs).e>999)
        return {ok:false,reason:"累計獲得オーブは正の数字で指定してください"};
      next.targetRunOrbs=str(targetRunOrbs);
    }catch{return {ok:false,reason:"累計獲得オーブの入力が不正です"};}
  }
  if(enabled!==undefined){
    if(typeof enabled!=="boolean")return {ok:false,reason:"ON/OFFが不正です"};
    if(enabled&&!s.engraving.owned.includes(ENGRAVING_AUTO_CONVERGE_ID))
      return {ok:false,reason:"自動収束の刻印が必要です"};
    if(enabled&&!a.enabled)next.lastAt=now; // Keep the existing 60s real-time guard.
    next.enabled=enabled;
  }
  Object.assign(a,next);
  return {ok:true,enabled:a.enabled,minReward:a.minReward,minSteps:a.minSteps,mode:a.mode,
    intervalSeconds:a.intervalSeconds,intervalMinutes:a.intervalMinutes,targetRunOrbs:a.targetRunOrbs};
}
export function autoConvergenceTick(s,now=Date.now(),offline=false) {
  if(offline||s.settings.automationEnabled===false||!s.intro.complete||s.convergenceCount===0||!s.engraving.autoConverge.enabled ||
    !s.engraving.owned.includes(ENGRAVING_AUTO_CONVERGE_ID))
    return {ok:false,reason:"自動収束の条件を満たしていません"};
  const a=s.engraving.autoConverge;
  const elapsed=now-a.lastAt;
  const extra=a.mode==="seconds"?a.intervalSeconds*1000:
    a.mode==="minutes"?a.intervalMinutes*60000:0;
  if(!Number.isFinite(now)||now<0||elapsed<Math.max(AUTO_CONVERGE_MIN_INTERVAL_MS,extra))
    return {ok:false,reason:"自動収束の待機中です"};
  if(a.mode==="earned"&&A(s.runOrbsEarned??"0").cmp(a.targetRunOrbs)<0)
    return {ok:false,reason:"周回累計オーブが指定値に達していません"};
  const q=convergenceQuote(s);
  if(q.steps<(s.engraving.autoConverge.minSteps||1)||A(q.reward).cmp(s.engraving.autoConverge.minReward)<0)
    return {ok:false,reason:"報酬閾値または必要オーブが不足しています"};
  const result=converge(s);
  if(result.ok){
    s.engraving.autoConverge.lastAt=now;
    event(s,"自動収束した。",now);
  }
  return result;
}
// DEC-20261224-001: soft-power long-term gain, rational price, equivalent-level migration.
export function compactBoostRatePerHour(baseLevel,offlineLevel){
  const q=COMPACT_BOOST;
  return CONFIG.confirmed.boostOfflineSecondsPerHour*Math.exp(
    (Math.log1p(q.longtermGainCoefficient*baseLevel)+Math.log1p(q.longtermGainCoefficient*offlineLevel))/6);
}
export function compactBoostPrice(index,level){
  const q=COMPACT_BOOST;
  // ceil(A - x) = A - floor(x). Avoid huge products rounding above A.
  const A=q.longtermPriceAsymptote;
  return A-Math.floor((A-q.baseCosts[index])*q.longtermPriceScale/(level+q.longtermPriceScale));
}
export function compactBoostEquivalentLevel(legacyLevel){
  if(legacyLevel===0)return 0;
  return Math.ceil(((1+COMPACT_BOOST.legacyGainStep*legacyLevel)**6-1)/COMPACT_BOOST.longtermGainCoefficient);
}
export function boostConfig(s){return isCompact(s)?COMPACT_BOOST:CONFIG.provisional.boostTrial;}
export function boostMaxTimeMultiplier(s){return boostConfig(s).timeMultipliers[s.boost.trialLevels?.[3]||0]||2;}
function allowedBoostMultiplier(value,max){return Number.isInteger(value)&&value<=max&&([2,3,5].includes(value)||value>=10);}
export function boostTimeMultiplier(s){
  if(s.mode==="lab")return CONFIG.provisional.boost.multiplier;
  const max=boostMaxTimeMultiplier(s),chosen=s.boost.selectedMultiplier;
  return isCompact(s)&&allowedBoostMultiplier(chosen,max)?chosen:max;
}
export function selectBoostMultiplier(s,value){
  if(!isCompact(s)||s.mode!=="normal")return {ok:false,reason:"新経済版で使用できます"};
  if(value===null){s.boost.selectedMultiplier=null;return {ok:true};}
  if(!allowedBoostMultiplier(value,boostMaxTimeMultiplier(s)))return {ok:false,reason:"解放済みの倍率を整数で入力してください"};
  s.boost.selectedMultiplier=value;return {ok:true};
}
export function boostConsumptionFactor(s){
  if(s.mode==="lab")return 1;
  const q=boostConfig(s);
  return 1-Math.min(q.maxReduction,(s.boost.trialLevels?.[4]||0)*q.efficiencyStep);
}
export function boostValues(s) {
  const c=CONFIG.confirmed;
  if(s.mode==="normal"){
    const q=boostConfig(s),u=s.boost.trialLevels||[0,0,0,0,0];
    return {capacity:isCompact(s)?q.capacityHours[u[2]]*3600:c.boostCapacitySeconds+u[2]*q.capacityStepSeconds,
      offlineRate:isCompact(s)?compactBoostRatePerHour(u[0],u[1])/3600:
        c.boostOfflineSecondsPerHour/3600*(1+u[0]*q.baseGainStep)*(1+u[1]*q.offlineGainStep),
      onlineRate:0,efficiency:c.offlineEfficiency,offlineCap:c.offlineCapSeconds,
      timeMultiplier:boostTimeMultiplier(s),maxTimeMultiplier:boostMaxTimeMultiplier(s),consumptionFactor:boostConsumptionFactor(s)};
  }
  // Legacy lab experiment stays separate from the five official roles.
  const u=s.boost.upgrades,b=PROPOSED.boost;
  return {capacity:Math.min(b.maxCapacitySeconds,c.boostCapacitySeconds+u[4]*b.capacityStepSeconds),
    onlineRate:0,
    offlineRate:c.boostOfflineSecondsPerHour*(1+u[2]*b.basicGainRateStep)*(1+u[3]*b.offlineGainMultiplierStep)/3600,
    efficiency:Math.min(b.maxOfflineEfficiency,c.offlineEfficiency+u[0]*b.offlineEfficiencyStep),
    offlineCap:Math.min(b.maxOfflineCapSeconds,c.offlineCapSeconds+u[1]*b.offlineCapStepSeconds),
    timeMultiplier:CONFIG.provisional.boost.multiplier,consumptionFactor:1};
}
export function boostTrialPurchaseQuote(s,index){
  if(s.mode!=="normal")return {ok:false,reason:"現在のモードでは購入できません"};
  const q=boostConfig(s),u=s.boost.trialLevels||[0,0,0,0,0];
  if(!Number.isInteger(index)||index<0||index>4)return {ok:false,reason:"強化IDが不正です"};
  const current=u[index];
  if(!Number.isSafeInteger(current)||current<0)return {ok:false,reason:"強化Lvが不正です",current};
  if(q.limits[index]!==null&&current>=q.limits[index])return {ok:false,reason:"強化上限に達しました",current};
  if(current>=Number.MAX_SAFE_INTEGER)return {ok:false,reason:"強化Lvが上限に達しました",current};
  let cost=isCompact(s)&&index<2?compactBoostPrice(index,current):
    Math.ceil(q.baseCosts[index]*(isCompact(s)?q.growthRates[index]:q.growth)**current);
  if(isCompact(s)&&index===2)cost=Math.min(cost,Math.floor(q.capacityHours[current]*3600*.75));
  const enough=s.boost.seconds>=cost;
  return {ok:enough,index,current,next:current+1,cost,reason:enough?"":"BOOST残量が不足しています"};
}
export function buyBoostTrialUpgrade(s,index){
  const q=boostTrialPurchaseQuote(s,index);
  if(!q.ok)return q;
  s.boost.seconds-=q.cost;
  s.boost.trialLevels[index]++;
  if(s.boost.seconds<1)s.boost.active=false;
  recordBoostAccounting(s,"upgrade",q.cost,Date.now(),"正式5系統・試験強化 "+index);
  event(s,"BOOSTの"+["基礎獲得","オフライン獲得","容量","時間倍率","消費効率"][index]+"がLv."+q.next+"になった。");
  return {ok:true,...q};
}
export function labBoostUpgrade(s,index){
  if(s.mode!=="lab")return {ok:false,reason:"費用・増加幅・上限は？？？です"};
  if(!Number.isInteger(index)||index<0||index>4)return {ok:false,reason:"強化IDが不正です"};
  if(s.boost.upgrades[index]>=PROPOSED.boost.limits[index])return {ok:false,reason:"検証上限に到達しました"};
  const cost=boostTrialCost(s.boost.upgrades[index]);
  if(s.boost.seconds<cost)return {ok:false,reason:"BOOST時間が不足しています"};
  s.boost.seconds-=cost;s.boost.upgrades[index]++;
  recordBoostAccounting(s,"upgrade",cost,Date.now(),"旧5系統・lab "+index);
  return {ok:true,cost};
}

/**
 * Online-only engraving automation: bounded operations and persistent
 * fractional credits make the result independent of display refresh rate.
 * No BOOST balance, offline stage, or saved legacy equipment is changed.
 */
function autoEngravingBuy(s,kind,quantity,priority){
  const ids=kind==="source"?SOURCE_IDS:MOMENT_IDS,previousMode=s.purchaseMode;
  let count=0;
  try{
    s.purchaseMode="1";
    for(let i=0;i<Math.min(quantity,ENGRAVING_AUTO_BATCH_LIMIT);i++){
      const offers=[];
      for(const id of ids){
        const quote=purchaseQuote(s,kind,id,"1");
        if(quote.enabled&&planAllows(s,kind,id,(kind==="source"?s.sources[id].level:s.moment[id])+1))
          offers.push({id,cost:A(quote.cost)});
      }
      if(!offers.length)break;
      sortAffordablePurchaseOffers(s,kind,priority,offers);
      if(!buy(s,kind,offers[0].id).ok)break;
      count++;
    }
  }finally{s.purchaseMode=previousMode;}
  return count;
}
function runEngravingAutomation(s,seconds,now,rng){
  if(seconds<=0||s.settings.automationEnabled===false)return;
  const runtime=s.engraving.runtime??(s.engraving.runtime=freshEngravingRuntime());
  const tapRate=engravingAutoTapRate(s);
  if(tapRate>0){
    const earned=engravingOrbAward(s,tapPower(s,now).mul(seconds*tapRate),rng);
    addOrbs(s,earned);
  }
  for(const [key,waitKey,kind,rate] of [
    ["autoMomentCredit","autoMomentWait","moment",engravingAutoMomentRate(s)],
    ["autoSourceCredit","autoSourceWait","source",engravingAutoSourceRate(s)]
  ]){
    const config=s.engraving.autoBuy[kind];
    // Automation never bypasses engraved unlocks and never runs while disabled.
    if(rate<=0||!config.enabled||kind==="source"&&!s.time.unlocked)continue;
    const total=Math.min(1000,runtime[key]+seconds*rate);
    runtime[key]=total;
    runtime[waitKey]=Math.min(config.intervalSeconds,(runtime[waitKey]||0)+seconds);
    if(runtime[waitKey]<config.intervalSeconds)continue;
    runtime[waitKey]=0;
    const due=Math.min(ENGRAVING_AUTO_BATCH_LIMIT,Math.floor(runtime[key]));
    runtime[key]-=due;
    const priority=config.priority==="auto"?
      (engravingAutoEfficient(s)?"efficient":"cheap"):config.priority;
    if(due>0)autoEngravingBuy(s,kind,due,priority);
  }
  // On-line only. The game loop calls this after the offline early-return,
  // so missed real-world time cannot buy engravings while the app is closed.
  const auto=s.engraving.autoEngraving;
  if(engravingLevel(s,AUTOMATIC_ENGRAVING_ID)>0&&auto?.enabled){
    auto.credit=Math.min(1000,auto.credit+seconds);
    const interval=engravingInterval(engravingLevel(s,AUTOMATIC_ENGRAVING_ID));
    const due=Math.min(ENGRAVING_AUTO_MAX_BATCH,Math.floor(auto.credit/interval));
    auto.credit=Math.max(0,auto.credit-due*interval);
    for(let i=0;i<due;i++){
      const offers=[];
      for(const id of ENGRAVING_IDS){
        const owned=s.engraving.owned.includes(id);
        if(owned&&auto.mode==="new"||!owned&&auto.mode==="upgrade")continue;
        const quote=owned?engravingTrialUpgradeQuote(s,id):engravingPurchaseQuote(s,id);
        if(!quote.ok||!quote.price)continue;
        if(A(s.surplusExistence).sub(quote.price).cmp(auto.minReserve)<0)continue;
        offers.push({id,owned,cost:A(quote.price)});
      }
      if(!offers.length)break;
      offers.sort((a,b)=>{
        if(auto.priority==="unowned"&&a.owned!==b.owned)return a.owned?1:-1;
        return comparePurchasePriority("engraving",auto.priority,a,b);
      });
      const chosen=offers[0];
      const result=chosen.owned?buyEngravingTrialUpgrade(s,chosen.id):buyEngraving(s,chosen.id);
      if(!result.ok)break;
    }
  }
}
export function advance(s,now=Date.now(),{offline=false,rng=Math.random}={}) {
  const dt=Math.max(0,(now-s.lastWall)/1000);
  if(!Number.isFinite(dt)||dt<=0){
    // Clock rollback grants nothing and updates the baseline to prevent
    // locking progression until the old future timestamp is reached.
    if(Number.isFinite(now)&&now>=0&&now<s.lastWall){
      // R2-Q11-035: do not grant time/rewards on a clock rollback.
      // Keep the anomaly visible, without changing prior rewards.
      event(s,"端末時計の逆行を検出。経過時間の報酬を付与せず再同期しました。",now);
      s.lastWall=now;
    }
    return {elapsed:0,gameSeconds:0,orbs:"0",boost:0,boostDiscarded:0};
  }
  s.lastWall=now;
  const b=boostValues(s),boostBefore=s.boost.seconds,totalBefore=A(s.totalOrbs);
  if(offline){
    // BOOST-CORE-001, BOOST-Q253/257: elapsed real-world time is credited to
    // BOOST only. No stage ticks, orbs, concepts, planets, draws, or purchases.
    const rawEarned=dt*b.offlineRate;
    // BOOST-Q469/499/500: previously saved over-cap balances remain usable.
    // Only NEW accrual is capped, never the verified saved balance.
    const space=Math.max(0,b.capacity-boostBefore);
    const credit=Math.min(space,rawEarned);
    s.boost.seconds=boostBefore+credit;
    s.boost.active=false;
    s.counters.offlineSeconds+=dt;
    // Stage time is paused: preserve remaining combo/buff, planetary age,
    // cooldown and automatic convergence safety windows, without a new save schema.
    const ms=dt*1000,rt=s.momentRuntime;
    for(const key of ["lastTap","comboUntil","comboExpire","hasteUntil",
      "sourceBuffUntil","synergyUntil","awakenUntil"]){
      if(Number.isFinite(rt?.[key])&&rt[key]>0)rt[key]+=ms;
    }
    for(const p of s.universe.planets)p.bornAt+=ms;
    const interference=s.universe.interference;
    if(interference.lastInduceAt>0)interference.lastInduceAt+=ms;
    if(s.engraving.autoConverge.lastAt>0)s.engraving.autoConverge.lastAt+=ms;
    const boostEarned=Math.max(0,s.boost.seconds-boostBefore);
    const boostDiscarded=Math.max(0,rawEarned-boostEarned);
    recordBoostAccounting(s,"earned",boostEarned,now,"現実オフライン");
    recordBoostAccounting(s,"discarded",boostDiscarded,now,"保有上限超過");
    if(dt>=10)recordOfflineReport(s.telemetry,{
      at:now,seconds:dt,effectiveSeconds:0,orbs:"0",boostEarned,boostDiscarded
    });
    return {elapsed:dt,gameSeconds:0,orbs:"0",boost:boostEarned,boostDiscarded};
  }
  // BOOST accumulation is offline-only; live active consumption is unchanged.
  let gameSeconds=dt;
  if(s.boost.active){
    // BOOST-CORE-004: exactly one game-time multiplier, no direct resource
    // multiplier or instant-tap surcharge. m-1 is a trial-only cost formula.
    const m=boostTimeMultiplier(s),factor=boostConsumptionFactor(s);
    if(m>1){
      const extra=Math.min(dt*(m-1),s.boost.seconds/factor),spent=Math.min(s.boost.seconds,extra*factor);
      s.boost.seconds=Math.max(0,s.boost.seconds-spent);
      gameSeconds+=extra;
      if(spent>0){
        const activeWall=extra/(m-1),startAt=now-dt*1000;
        recordBoostAccounting(s,"spent",spent,now,"時間倍率（暫定）",{
          from:startAt,to:startAt+activeWall*1000,realSeconds:activeWall,
          effectiveBoostSeconds:spent,gameSeconds:activeWall*m,multiplier:m
        });
      }
      if(s.boost.seconds<=0)s.boost.active=false;
    }else s.boost.active=false; // BOOST-Q219: time x1 is OFF, consumes nothing
  }
  s.counters.onlineSeconds+=dt;
  // Unlock at the end of the earning tick; do not credit its elapsed time
  // to the new stage retroactively. Subsequent ticks advance Time normally.
  const timeWasUnlocked=s.time.unlocked;
  // FLOW augments time-dependent progress once, after BOOST has independently
  // calculated its own spendable game seconds. Neither tap rewards nor BOOST
  // charging receive an extra resource multiplier.
  if(s.time.unlocked)gameSeconds*=1+growthBonuses(s,CONTENT.concepts).time;
  let gained=A(0);
  if(s.intro.complete&&isCompact(s)){
    const factor=s.time.unlocked?1+growthBonuses(s,CONTENT.concepts).source:1;
    const tx=executeCompact(s,c=>compactAdvance(c,gameSeconds,dt,factor));
    commitCompact(s,tx,now);gained=tx.gained;
  }else if(s.intro.complete){
    // Source production, autonomous taps and periodic effects use the same engine.
    // Online stage simulation uses the same effective time only once.
    const base=baseProduction(s),factor=existenceMultiplier(s);
    const elapsedSeconds=gameSeconds;
    const proj=setsunaProjection(s,base.div(factor),now);
    proj.lastTick=now-dt*1000;
    const report=SETSUNA.advance(proj,now,{seconds:elapsedSeconds,offline:false,rng});
    rememberSetsuna(s,proj);
    gained=A(report.source).mul(factor).add(base.mul(Math.max(0,gameSeconds-elapsedSeconds)));
    gained=engravingOrbAward(s,gained,rng);
    if(s.time.unlocked)gained=gained.mul(1+growthBonuses(s,CONTENT.concepts).source);
    addOrbs(s,gained);
  }
  if(timeWasUnlocked){
    const mods=growthBonuses(s,CONTENT.concepts),timeSeconds=gameSeconds;
    s.time.elapsed+=timeSeconds;
    const report=advanceTimeResidues(s,CONTENT.concepts,timeSeconds,rng);
    if(report.recognized.length)
      event(s,"新しい概念を認識した："+report.recognized.map(id=>CONTENT.concepts.find(c=>c.id===id)?.name).join("・"));
    tryDirectionMiracle(s,timeSeconds,rng);
    s.time.worldSeconds=Math.min(1,s.time.worldSeconds+
      timeSeconds*(1+mods.world)/(48*3600)); // PROVISIONAL trial: 48h vs former 24h.
    checkUniverse(s);
  }
  if(s.universe.unlocked){
    const interference=s.universe.interference;
    const transferGrowthBonuses=new Map(),growthBlocks=new Map();
    for(const t of [...interference.transfers]){
      const from=planet(s,t.from),to=planet(s,t.to);
      if(!from||!to||t.remainingSeconds<=0)continue;
      const active=Math.min(gameSeconds,t.remainingSeconds);
      const factor=Math.min(2,1.01**Math.min(100,Math.floor(Number(from.stats.activity||0)/100)));
      const wouldGrow=A(active/60).mul(factor);
      growthBlocks.set(t.from,(growthBlocks.get(t.from)||A(0)).add(wouldGrow));
      transferGrowthBonuses.set(t.to,(transferGrowthBonuses.get(t.to)||A(0)).add(wouldGrow.mul(.5)));
      t.remainingSeconds=Math.max(0,t.remainingSeconds-gameSeconds);
    }
    interference.transfers=interference.transfers.filter(t=>t.remainingSeconds>0&&planet(s,t.from)&&planet(s,t.to));
    for(const [id,cooldown] of Object.entries(interference.stabilizeCooldowns)){
      if(!planet(s,id))delete interference.stabilizeCooldowns[id];
      else interference.stabilizeCooldowns[id]=Math.max(0,cooldown-gameSeconds);
    }
    const planetGrowthFactor=1+growthBonuses(s,CONTENT.concepts).planetGrowth;
    const observationFactor=1+growthBonuses(s,CONTENT.concepts).observation;
    for(const p of [...s.universe.planets]){
      const activity=Math.min(2,1.01**Math.min(100,p.stats.activity?Math.floor(Number(p.stats.activity)/100):0));
      const growth=A(gameSeconds/60).mul(activity).mul(planetGrowthFactor).sub(growthBlocks.get(p.id)||A(0))
        .add(transferGrowthBonuses.get(p.id)||A(0));
      p.stats.mass=add(p.stats.mass,growth);
      if(!p.evidence||typeof p.evidence!=="object")p.evidence={};
      p.evidence.naturalTicks=(p.evidence.naturalTicks||0)+gameSeconds/60;
      if(p.evidence.investments>0&&!p.observed.includes("mass")){
        p.observed.push("mass");event(s,"質量：自然成長と資源投入による増加を認識した。");
      }
      if((now-p.bornAt)>=600000&&!p.observed.includes("age")){
        p.observed.push("age");event(s,"星齢：惑星が生まれてからの時間だと認識した。");
      }
      if(Number(p.stats.temperature)>=1&&Number(p.stats.energy)>=1){
        if(addKnowledge(s.universe,"heat",Math.min(10,gameSeconds/60*10*observationFactor)))event(s,"熱の循環という現象を理解した。");
        if(knowledgeLevel(s.universe,"heat")>=100&&!p.observed.includes("temperature"))p.observed.push("temperature");
      }
      if(Number(p.stats.pressure)>=1){
        if(addKnowledge(s.universe,"pressure",Math.min(10,gameSeconds/60*10*observationFactor)))event(s,"惑星内部の圧力を理解した。");
        if(knowledgeLevel(s.universe,"pressure")>=100&&!p.observed.includes("pressure"))p.observed.push("pressure");
      }
      if(p.core?.started||p.core?.formed){
        const result=advanceCore(p,s.universe,gameSeconds,(message)=>event(s,message,now));
        if(result.life&&!s.life.unlocked){
          s.life.unlocked=true;
          achievement(s,"firstLife","《生命》を認識した。微生物・有機生物の段階へ進む。");
        }
      }
    }
    s.universe.resourceAccumulator+=gameSeconds;
    const draws=Math.min(360,Math.floor(s.universe.resourceAccumulator/60));
    s.universe.resourceAccumulator-=draws*60;
    for(let i=0;i<draws;i++){
      for(const p of s.universe.planets)receive(s,confirmedResourceBag(p.stats.mass,p.stats,rng));
    }
    // Natural final collapse uses a hazard, not a scheduled death timer.
    for(const p of [...s.universe.planets]){
      const hazard=collapseHazardPerMinute(p.stats)*(p.core?.formed ? .7 : 1);
      if(rng()<1-Math.pow(1-hazard,gameSeconds/60))collapsePlanet(s,p.id,rng,now);
    }
    if(s.settings.automationEnabled!==false&&s.universe.autoGenerate&&autoPlanetAvailable(s.universe)){
      s.universe.autoAccumulator+=gameSeconds;
      const ticks=Math.min(20,Math.floor(s.universe.autoAccumulator/300));
      s.universe.autoAccumulator-=ticks*300;
      for(let i=0;i<ticks;i++)autoPlanetOnce(s,now);
    }
  }
  if(!isCompact(s)){
    if(s.intro.complete)runEngravingAutomation(s,gameSeconds,now,rng);
    autoConvergenceTick(s,now,false);
  }
  if(s.mode==="lab"){
    if(s.engraving.active.includes("autoTap"))addOrbs(s,tapPower(s).mul(gameSeconds));
    if(s.engraving.active.includes("autoSource")){
      const mode=s.purchaseMode;s.purchaseMode="1";
      const ids=[...SOURCE_IDS].sort((a,b)=>A(purchaseQuote(s,"source",a).cost).cmp(purchaseQuote(s,"source",b).cost));
      if(ids[0])buy(s,"source",ids[0]);s.purchaseMode=mode;
    }
    if(s.convergenceCount>0&&s.engraving.active.includes("autoConverge")&&A(s.runOrbsEarned??"0").cmp(CONFIG.lab.autoConvergeOrbs)>=0)converge(s);
  }
  sampleActualOrbs(s.telemetry,now,s.totalOrbs);
  return {elapsed:dt,gameSeconds,orbs:gained.toString(),boost:s.boost.seconds-boostBefore};
}
// Explicit test-mode-only grants. Do not mint resources or achievements in
// normal saves. Keep test cumulative existence consistent with its balance.
export function labGrant(s,kind,value){
  if(s.mode!=="lab")return {ok:false,reason:"テストモード専用です"};
  if(!["orbs","existence"].includes(kind))return {ok:false,reason:"対象が不正です"};
  try{
    const amount=A(String(value).trim());
    const limit=kind==="orbs"?"1e2000000":"1e6";
    if(amount.cmp(0)<=0||amount.cmp(limit)>0)return {ok:false,reason:"入力範囲外です（上限 "+limit+"）"};
    if(kind==="orbs"){
      const wallet=A(s.orbs).add(amount),total=A(s.totalOrbs).add(amount),run=A(s.runOrbsEarned??"0").add(amount);
      s.orbs=wallet.toString();s.totalOrbs=total.toString();s.runOrbsEarned=run.toString();
    }else{
      const wallet=A(s.surplusExistence).add(amount),total=A(s.totalExistenceEarned).add(amount);
      s.surplusExistence=wallet.toString();s.totalExistenceEarned=total.toString();
    }
    if(!s.intro.complete){s.intro.complete=true;s.intro.touches=CONFIG.provisional.introTouches;}
    checkTimeUnlock(s);
    return {ok:true};
  }catch(error){return {ok:false,reason:"正の数値を入力してください（例：1e1000000）"};}
}
export function labAction(s,action,now=Date.now()) {
  if(s.mode!=="lab")return {ok:false,reason:"検証用セーブでのみ利用できます"};
  if(action==="orbs"){addOrbs(s,"1e12");return {ok:true};}
  if(action==="existence"){if(!s.intro.complete){s.intro.complete=true;s.intro.touches=CONFIG.provisional.introTouches;}s.surplusExistence=add(s.surplusExistence,10);return {ok:true};}
  if(action==="directions"){s.time.unlocked=true;s.time.revealedDirections=6;return {ok:true};}
  if(action==="common"){s.time.common+=100;return {ok:true};}
  if(action==="concept"){s.time.residues.TC001=(s.time.residues.TC001||0)+10;return {ok:true};}
  if(action==="world"){s.time.unlocked=true;s.time.revealedDirections=6;s.time.worldSeconds=1;checkUniverse(s);return {ok:true};}
  if(action==="sourceMax"){s.time.unlocked=true;s.sources.SOURCE_01.level=1000000;return {ok:true};}
  if(action==="observe"){const p=planet(s);if(p)p.observed=[...STAT_IDS];s.engraving.observationUnlocked=true;achievement(s,"engravingObservation","【検証】《刻印の観測》表示を解放した。");return {ok:true};}
  if(action==="resources"){CONTENT.resources.forEach(x=>{s.universe.resources[x.id]=add(s.universe.resources[x.id]||0,100);if(!s.universe.discoveredResources.includes(x.id))s.universe.discoveredResources.push(x.id);});return {ok:true};}
  if(action==="mass"){const p=planet(s);if(!p)return {ok:false,reason:"先に惑星を生成してください"};p.stats.mass="1e2";p.stats.pressure="0";return {ok:true};}
  if(action==="collapse")return labCollapse(s);
  if(action==="life"){s.life.unlocked=true;return {ok:true};}
  if(action==="boost"){
    const previous=s.boost.seconds;
    s.boost.seconds=boostValues(s).capacity;
    recordBoostAccounting(s,"earned",Math.max(0,s.boost.seconds-previous),now,"lab検証用補充");
    return {ok:true};
  }
  if(action==="offline"){s.lastWall=now-8*3600*1000;return {ok:true,report:advance(s,now,{offline:true})};}
  return {ok:false,reason:"不明な検証操作です"};
}
// Legacy migration is deliberately conservative: particles -> ordinary orbs, NOT existence.
// Unmappable dust, permanent levels and rank mechanics stay in an archived original.
export function migrateLegacy(raw,now=Date.now(),boostRaw=null) {
  const g=raw?.kind==="kotowari-backup"?raw.game:raw;
  if(!g||typeof g!=="object"||Array.isArray(g)||!Number.isFinite(g.particles)||!Number.isFinite(g.stage))
    throw Error("旧セーブ形式として認識できません");
  const s=createState(now,"normal");
  const stage=integer(g.stage,4);
  const hadProgress=stage>=1||g.particles>0||finite(g.total)>0||finite(g.clickLevel)>0||finite(g.autoLevel)>0;
  // 旧版には演出型の序章がないため、操作済みデータは導入を省略して保護する。
  s.intro.complete=hadProgress;s.intro.touches=s.intro.complete?CONFIG.provisional.introTouches:0;
  s.orbs=str(Math.max(0,g.particles));s.totalOrbs=str(Math.max(0,finite(g.total)));
  // Previous total earnings do not establish the active run total.
  s.runOrbsEvidence="legacy-unverified";
  s.moment.tap=integer(g.clickLevel,1000000);
  // The old multLevel affected both tap and auto; retain it only in archive, not a guessed equivalent.
  const k=g.kotowari||{};
  SOURCE_IDS.forEach((id,i)=>s.sources[id].level=integer(k.sourceLevels?.[i],1000000));
  s.time.unlocked=stage>=2||Object.values(s.sources).some(x=>x.level>0);
  s.time.revealedDirections=stage>=2?6:1; // Old UI exposed all six; do not revoke known information.
  if(Array.isArray(k.selectedPrinciples)&&stage>=2){
    s.time.selected=[...new Set(k.selectedPrinciples.filter(x=>Number.isInteger(x)&&x>=0&&x<6))].slice(0,3);
    if(!s.time.selected.length)s.time.selected=[0];
    s.time.weights=Array.from({length:6},(_,i)=>Math.max(0,finite(k.principleWeights?.[i])));
    normalizeWeights(s);
  }
  for(const id of CONCEPT_IDS){
    if(integer(k.residues?.[id]))s.time.residues[id]=integer(k.residues[id]);
    if(integer(k.concepts?.[id]))s.time.concepts[id]=integer(k.concepts[id]);
  }
  s.time.worldSeconds=Math.max(0,finite(k.worldTime));
  s.time.eventHappened=stage>=3;s.universe.unlocked=stage>=3;s.life.unlocked=stage>=4;
  for(const r of CONTENT.resources){
    const old=`R${r.rank}-${r.id.split("_")[1]}`;
    const value=k.material?.[old]??k.material?.[r.id];
    if(typeof value==="number"&&Number.isFinite(value)&&value>=0){
      s.universe.resources[r.id]=str(value);
      if(value>0 || (k.unlockedResources||[]).includes(old))s.universe.discoveredResources.push(r.id);
    }
  }
  if(stage>=3&&k.planetStats){
    const res=createPlanet(s,now);
    const p=planet(s,res.id);
    for(const stat of CONTENT.stats.filter(x=>x.id!=="age")){
      const v=k.planetStats[stat.name];
      if(Number.isFinite(v)&&v>=0)p.stats[stat.id]=str(v);
    }
    p.bornAt=now-Math.max(0,finite(k.planetStats["星齢"]))*1000;
    p.observed=[...STAT_IDS];
  }
  if(s.intro.complete)s.achievements.push("foundation");
  const boost=boostRaw||raw.boost;
  if(boost&&Number.isFinite(boost.seconds)){
    // Legacy raw bytes stay archived by SaveStore; no 60m confiscation.
    s.boost.seconds=Math.max(0,boost.seconds);
    s.boost.timeOnlyMigration={version:1,at:now,
      previousActive:typeof boost.active==="boolean"?boost.active:null,
      source:"legacy-v01-v30",
      ...(Array.isArray(boost.upgrades)&&boost.upgrades.length===5&&
        boost.upgrades.every(x=>Number.isInteger(x)&&x>=0&&x<=10000)?
        {legacyUpgradeLevels:[...boost.upgrades]}:{})};
    s.boost.active=false;
  }
  s.settings={...s.settings,...Object.fromEntries(Object.entries(raw.settings||{}).filter(([k,v])=>k in s.settings && typeof v===typeof s.settings[k]))};
  s.migration={from:"legacy-v01-v30",at:now,legacyStage:stage,
    preserved:["オーブ","累計オーブ","タップ効率レベル","源レベル","残滓・概念","宇宙資源","既知ステージ"],
    archived:["星屑","旧永続強化","旧増幅器","自動生成装置","惑星ランク・欠片","旧崩壊回数"],
    note:"旧版の数値を新しい存在値へ推測変換していません。旧キー・旧版プレイは残ります。"};
  if(Array.isArray(g.events))s.events=g.events.filter(x=>x&&Number.isFinite(x.at)&&typeof x.text==="string").slice(-100).map(x=>({at:x.at,text:"【旧版】"+x.text.slice(0,450)}));
  event(s,"以前の進行データを引き継ぎました。",now);
  // Offline accounting uses new rules once, at load, not every refresh.
  s.lastWall=Math.min(now,Math.max(s.createdAt-31536000000,finite(g.lastSave,now)));
  return s;
}
export function validateState(input,expectedMode=null,context=null) {
  if(!input||typeof input!=="object"||Array.isArray(input)||input.schemaVersion!==31)
    throw Error("この版で扱えないセーブ形式です");
  const s=clone(input),fail=msg=>{throw Error("セーブが不正です："+msg);};
  if(!["normal","lab"].includes(s.mode))fail("モード");
  if(expectedMode&&s.mode!==expectedMode)fail("通常データと検証データは混ぜられません");
  for(const k of ["createdAt","lastWall"])if(!Number.isFinite(s[k])||s[k]<0||s[k]>1e15)fail(k);
  for(const k of ["orbs","totalOrbs","surplusExistence","totalExistenceEarned"])s[k]=str(s[k]);
  // A prior run has no provable earned total; never infer it from wallet/spend.
  if(s.runOrbsEarned===undefined)s.runOrbsEarned="0";
  if(s.runOrbsEvidence===undefined)s.runOrbsEvidence="legacy-unverified";
  s.runOrbsEarned=str(s.runOrbsEarned);
  if(!["verified","legacy-unverified"].includes(s.runOrbsEvidence))fail("周回獲得履歴");
  if(typeof s.intro?.complete!=="boolean"||!Number.isSafeInteger(s.intro.touches)||s.intro.touches<0)fail("導入");
  if(!Number.isSafeInteger(s.revision)||s.revision<0)fail("保存世代");
  // Upgrade migration: old v3.1-3.6 saves only have tap/amplify.
  if(!s.moment||typeof s.moment!=="object"||Array.isArray(s.moment))fail("刹那");
  for(const id of MOMENT_IDS){
    if(s.moment[id]===undefined)s.moment[id]=0;
    if(!Number.isInteger(s.moment[id])||s.moment[id]<0||s.moment[id]>1000000)fail("刹那 "+id);
  }
  const r=s.momentRuntime??{};
  if(!r||typeof r!=="object"||Array.isArray(r))fail("刹那状態");
  const normalized=freshMomentRuntime();
  for(const key of SETSUNA_RUNTIME_KEYS){
    let v=r[key];
    if(v===undefined && key==="comboExpire")v=r.comboUntil; // v3.8 save migration
    if(v===undefined)continue;
    if(key==="flowQueue"){
      if(!Array.isArray(v)||v.length>120)fail("刹那の予約生産");
      normalized.flowQueue=v.map(x=>{
        if(!x||typeof x!=="object"||!Number.isFinite(x.remaining)||x.remaining<0||x.remaining>5)fail("刹那の分散時間");
        return {left:str(x.left),remaining:x.remaining};
      });
    }else if(key==="miracleHistory"){
      if(!Array.isArray(v)||v.length>10)fail("奇跡履歴");
      normalized.miracleHistory=v.map(x=>{
        if(!x||!Number.isFinite(x.at)||x.at<0||x.at>1e15)fail("奇跡時刻");
        return {at:x.at,amount:str(x.amount)};
      });
    }else if(key==="stored")normalized.stored=str(v);
    else if(!Number.isFinite(v)||v<0||v>1e15)fail("刹那の内部値 "+key);
    else normalized[key]=v;
  }
  s.momentRuntime=normalized;
  for(const id of SOURCE_IDS){
    const x=s.sources?.[id];
    if(!x||!Number.isInteger(x.level)||x.level<0||x.level>1000000||!Number.isInteger(x.plus)||x.plus<0||x.plus>1000000)fail("源 "+id);
    if(!Array.isArray(x.effects)||x.effects.length>7||x.effects.some(y=>typeof y!=="string"))fail("源効果");
    if(new Set(x.effects).size!==x.effects.length)fail("源効果重複");
    if(x.effects.some(marker=>marker.startsWith("final:")&&marker!==sourceFinalMarker(id)))fail("源効果ID");
    if((x.level>=CONFIG.confirmed.sourceMaxLevel||x.plus>0)&&FINAL_EFFECTS[id])earnSourceFinal(s,id);
  }
  const priorCycle=s.sourceCycle;
  if(priorCycle!==undefined){
    if(!priorCycle||typeof priorCycle!=="object"||Array.isArray(priorCycle)||
       !Array.isArray(priorCycle.reached)||priorCycle.reached.length>30||
       priorCycle.reached.some(id=>!SOURCE_IDS.includes(id))||
       new Set(priorCycle.reached).size!==priorCycle.reached.length||
       typeof priorCycle.unlocked!=="boolean")fail("源の一巡履歴");
  }
  const cycle=sourceCycleStatus(s);
  if(priorCycle?.unlocked&&cycle.reached!==30)fail("源の一巡達成フラグ");
  s.sourceCycle={reached:cycle.reachedIds,unlocked:cycle.unlocked};
  if(!modeSet.has(s.purchaseMode))fail("購入モード");
  if(!Number.isInteger(s.convergenceCount)||s.convergenceCount<0)fail("収束回数");
  const t=s.time;if(t&&t.miracles===undefined)t.miracles=[];if(!t||typeof t.unlocked!=="boolean"||!Number.isInteger(t.revealedDirections)||t.revealedDirections<1||t.revealedDirections>6)fail("時");
  if(!Array.isArray(t.selected)||!t.selected.length||t.selected.length>3||new Set(t.selected).size!==t.selected.length||t.selected.some(i=>!Number.isInteger(i)||i<0||i>=t.revealedDirections))fail("配分");
  if(!Array.isArray(t.weights)||t.weights.length!==6||t.weights.some(v=>!Number.isFinite(v)||v<0||v>100))fail("比率");
  if(t.allocationHistory===undefined)t.allocationHistory={};
  if(!t.allocationHistory||typeof t.allocationHistory!=="object"||Array.isArray(t.allocationHistory)||
    Object.keys(t.allocationHistory).length>41)fail("方向配分の履歴");
  for(const [key,weights] of Object.entries(t.allocationHistory)){
    const ids=key.split(",").map(Number);
    if(!/^[0-5](,[0-5]){0,2}$/.test(key)||new Set(ids).size!==ids.length||
      allocationKey(ids)!==key||ids.some(i=>i>=t.revealedDirections)||
      !Array.isArray(weights)||weights.length!==6||weights.some((v,i)=>
        !Number.isFinite(v)||v<0||v>100||(!ids.includes(i)&&v!==0))||
      Math.abs(weights.reduce((n,v)=>n+v,0)-100)>1e-8)fail("方向配分の履歴");
  }
  for(const k of ["elapsed","worldSeconds","common","residueAccumulator"])if(!Number.isFinite(t[k])||t[k]<0)fail("時の数値");
  if(!Number.isSafeInteger(t.common))fail("共通残滓");
  if(!Array.isArray(t.miracles)||t.miracles.length>5||t.miracles.some(v=>!Number.isInteger(v)||v<1||v>5))fail("方向解放履歴");
  for(const key of ["residues","concepts"]){
    if(!t[key]||typeof t[key]!=="object"||Array.isArray(t[key]))fail("概念データ");
    for(const [id,v] of Object.entries(t[key]))if(!CONCEPT_IDS.includes(id)||!Number.isSafeInteger(v)||v<0)fail("概念ID・数量");
  }
  try {ensureTimeGrowth(t,CONTENT.concepts);}catch(error){fail("累計残滓・熟練度："+error.message);}
  const u=s.universe;if(u){
    if(u.autoGenerate===undefined)u.autoGenerate=false;
    if(u.autoAccumulator===undefined)u.autoAccumulator=0;
    if(u.autoReserve===undefined)u.autoReserve=0;
    if(u.knowledge===undefined)u.knowledge={};
    if(u.interference===undefined)u.interference={transfers:[],nextTransferId:1,lastInduceAt:0,stabilizeCooldowns:{}};
  }
  if(!u||!Array.isArray(u.planets)||u.planets.length>20)fail("宇宙");
  if(!Number.isInteger(u.maxPlanets)||u.maxPlanets<1||u.maxPlanets>20||!Number.isInteger(u.nextPlanetId)||u.nextPlanetId<1)fail("惑星数");
  if(new Set(u.planets.map(p=>p.id)).size!==u.planets.length)fail("惑星ID重複");
  for(const p of u.planets){
    if(typeof p.id!=="string"||!/^PLANET_\d+$/.test(p.id)||!Number.isFinite(p.bornAt)||p.bornAt<0)fail("惑星ID・星齢");
    for(const id of STAT_IDS.filter(x=>x!=="age"))p.stats[id]=str(p.stats?.[id]);
    if(!Array.isArray(p.observed)||p.observed.some(x=>!STAT_IDS.includes(x)))fail("観測");
    p.core=makeCoreState(p.core);
    if(p.evidence===undefined)p.evidence={};
    if(!p.core||typeof p.core.formed!=="boolean"||typeof p.core.started!=="boolean"||
       !Number.isFinite(p.core.progress)||p.core.progress<0||p.core.progress>100||
       !Number.isFinite(p.core.pulses)||p.core.pulses<0||
       !Number.isFinite(p.core.pulseAccumulator)||p.core.pulseAccumulator<0||
       !Number.isFinite(p.core.surfaceCount)||p.core.surfaceCount<0||
       !Number.isInteger(p.core.lifeStage)||p.core.lifeStage<0||p.core.lifeStage>3)fail("コア状態");
    if(!p.evidence||typeof p.evidence!=="object"||Array.isArray(p.evidence))fail("観測証拠");
    if(p.evidence.investmentsByResource===undefined)p.evidence.investmentsByResource={};
    const invested=p.evidence.investmentsByResource;
    if(!invested||typeof invested!=="object"||Array.isArray(invested))fail("投入資源台帳");
    for(const [rid,quantity] of Object.entries(invested)){
      if(!RESOURCE_IDS.includes(rid))fail("投入資源ID");
      invested[rid]=str(quantity);
    }
    for(const [id,v]of Object.entries(p.pendingResources||{})){if(!RESOURCE_IDS.includes(id))fail("報酬ID");p.pendingResources[id]=str(v);}
  }
  if(!u.resources||typeof u.resources!=="object"||Array.isArray(u.resources))fail("資源");
  for(const [id,v] of Object.entries(u.resources)){if(!RESOURCE_IDS.includes(id))fail("資源ID");u.resources[id]=str(v);}
  if(!Array.isArray(u.discoveredResources)||u.discoveredResources.some(id=>!RESOURCE_IDS.includes(id)))fail("資源発見");
  if(!Array.isArray(u.unlockedRanks)||u.unlockedRanks.some(x=>!Number.isInteger(x)||x<1||x>6))fail("Rank");
  if(![null,"A","B"].includes(u.receiptMode))fail("受取方式");
  if(typeof u.autoGenerate!=="boolean"||!Number.isFinite(u.autoAccumulator)||u.autoAccumulator<0)fail("自動生成状態");
  if(!Number.isSafeInteger(u.autoReserve)||u.autoReserve<0||u.autoReserve>1000000)fail("自動生成の最低保有量");
  if(!u.knowledge||typeof u.knowledge!=="object"||Array.isArray(u.knowledge))fail("理解度");
  for(const [id,v] of Object.entries(u.knowledge)){
    if(!KNOWLEDGE_IDS.includes(id)||!Number.isFinite(v)||v<0||v>100)fail("理解度の範囲");
  }
  const iv=u.interference;
  if(!iv||typeof iv!=="object"||Array.isArray(iv)||!Array.isArray(iv.transfers)||
    iv.transfers.length>10||!Number.isSafeInteger(iv.nextTransferId)||iv.nextTransferId<1||
    !Number.isFinite(iv.lastInduceAt)||iv.lastInduceAt<0||iv.lastInduceAt>1e15||
    !iv.stabilizeCooldowns||typeof iv.stabilizeCooldowns!=="object"||Array.isArray(iv.stabilizeCooldowns))
      fail("惑星干渉データ");
  const seenTransferIds=new Set(),occupiedPlanets=new Set();
  for(const t of iv.transfers){
    if(typeof t.id!=="string"||!/^TRANSFER_\d+$/.test(t.id)||
       !u.planets.some(p=>p.id===t.from)||!u.planets.some(p=>p.id===t.to)||
       t.from===t.to||!Number.isFinite(t.remainingSeconds)||
       t.remainingSeconds<=0||t.remainingSeconds>600||
       seenTransferIds.has(t.id)||occupiedPlanets.has(t.from)||occupiedPlanets.has(t.to))
      fail("成長移転");
    seenTransferIds.add(t.id);occupiedPlanets.add(t.from);occupiedPlanets.add(t.to);
  }
  for(const [id,v] of Object.entries(iv.stabilizeCooldowns)){
    if(!u.planets.some(p=>p.id===id)||!Number.isFinite(v)||v<0||v>300)fail("安定化待機");
  }
  const e=s.engraving;
  if(!e||typeof e!=="object"||Array.isArray(e))fail("刻印");
  // Additive v3.17 migration; preserve the historical lab-only four-node list.
  if(e.owned===undefined)e.owned=[];
  if(e.equipped===undefined)e.equipped=[];
  // Old ownership proves a purchase, not the numerical level of a new system.
  if(e.levels===undefined)e.levels={};
  if(e.trialLevels===undefined)e.trialLevels={};
  if(!e.trialLevels||typeof e.trialLevels!=="object"||Array.isArray(e.trialLevels)||
     Object.entries(e.trialLevels).some(([id,v])=>!ENGRAVING_IDS.includes(id)||!e.owned.includes(id)||
       !Number.isSafeInteger(v)||v<0||v>ENGRAVING_TRIAL.maxExtraLevels))fail("刻印試験強化");
  if(!e.levels||typeof e.levels!=="object"||Array.isArray(e.levels)||
      Object.entries(e.levels).some(([id,level])=>!ENGRAVING_IDS.includes(id)||
        !Number.isSafeInteger(level)||level<1||level>1000000||!e.owned.includes(id)))fail("刻印Lv");
  if(e.autoConverge===undefined)e.autoConverge={enabled:false,minReward:AUTO_CONVERGE_DEFAULT_MIN_REWARD,lastAt:0};
  if(e.autoConverge.minSteps===undefined)e.autoConverge.minSteps=1;
  // Verify additive per-run purchase evidence and automation preferences.
  // Old saves have no trustworthy run purchase log; leave their historical
  // levels untouched and start new verifiable counters at zero.
  if(e.runPurchases===undefined)e.runPurchases=freshRunPurchases();
  if(!e.runPurchases||!validateRunPurchaseMap(e.runPurchases.moment,MOMENT_IDS)||
     !validateRunPurchaseMap(e.runPurchases.source,SOURCE_IDS))fail("周回別購入履歴");
  if(e.autoEngraving===undefined)e.autoEngraving=freshAutoEngraving();
  const automatic=e.autoEngraving;
  if(automatic?.priority==="expensive")automatic.priority="grade";
  if(!automatic||typeof automatic!=="object"||Array.isArray(automatic)||
     typeof automatic.enabled!=="boolean"||!ENGRAVE_ORDER.includes(automatic.priority)||
     !ENGRAVE_MODES.includes(automatic.mode)||
     typeof automatic.minReserve!=="string"||
     !/^(?:\d+)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(automatic.minReserve)||
     A(automatic.minReserve).cmp(0)<0||A(automatic.minReserve).cmp("1e100")>0||
     !Number.isFinite(automatic.credit)||automatic.credit<0||automatic.credit>1000)
    fail("刻印の自動購入設定");
  if(automatic.enabled&&engravingLevel(s,AUTOMATIC_ENGRAVING_ID)<1)fail("刻印自律の解放状態");
  automatic.minReserve=str(automatic.minReserve);
  if(e.presetSystem===undefined)e.presetSystem=freshPresetSystem();
  // Historical "expensive" settings now mean highest affordable series grade.
  for(const preset of e.presetSystem?.presets||[]){
    if(!preset)continue;
    for(const k of ["moment","source"]){
      if(preset[k]?.priority==="expensive")preset[k].priority="grade";
    }
  }
  if(!validatePresets(e.presetSystem,MOMENT_IDS,SOURCE_IDS))fail("周回プリセット");
  if(e.presetSystem.activePreset!==null&&!s.engraving.owned.includes(PRESET_ENGRAVING_ID))
    fail("周回設計の解放状態");
  const defaultAuto=createState().engraving;
  // Upgrade old saves without altering verified ownership, purchased levels or saved credits.
  if(e.autoBuy===undefined)e.autoBuy=structuredClone(defaultAuto.autoBuy);
  if(e.autoConverge.mode===undefined)e.autoConverge.mode="ready";
  if(e.autoConverge.intervalSeconds===undefined)e.autoConverge.intervalSeconds=60;
  if(e.autoConverge.intervalMinutes===undefined)e.autoConverge.intervalMinutes=1;
  if(e.autoConverge.targetRunOrbs===undefined)e.autoConverge.targetRunOrbs="1000";
  if(e.runtime===undefined)e.runtime=freshEngravingRuntime();
  if(!e.runtime||typeof e.runtime!=="object"||Array.isArray(e.runtime))fail("刻印自動化状態");
  for(const k of ["autoMomentWait","autoSourceWait"])
    if(e.runtime[k]===undefined)e.runtime[k]=0;
  for(const k of ["autoTapCredit","autoMomentCredit","autoSourceCredit"])
    if(!Number.isFinite(e.runtime[k])||e.runtime[k]<0||e.runtime[k]>1000)fail("刻印自動化残高");
  for(const k of ["autoMomentWait","autoSourceWait"])
    if(!Number.isFinite(e.runtime[k])||e.runtime[k]<0||e.runtime[k]>60)fail("刻印自動化待機時間");
  if(!e.autoBuy||typeof e.autoBuy!=="object"||Array.isArray(e.autoBuy))fail("自動購入設定");
  for(const k of ["moment","source"]){
    const a=e.autoBuy[k];
    if(a?.priority==="expensive")a.priority="grade";
    if(!a||typeof a!=="object"||typeof a.enabled!=="boolean"||
       !["auto","cheap","grade","efficient"].includes(a.priority)||
       !Number.isSafeInteger(a.intervalSeconds)||a.intervalSeconds<1||a.intervalSeconds>60)
      fail("自動購入の設定");
  }
  if(!Array.isArray(e.active)||e.active.some(x=>!CONTENT.engravings.some(y=>y.id===x)))fail("旧刻印");
  const checkIds=(list,label)=>{
    if(!Array.isArray(list)||list.length>30||new Set(list).size!==list.length||
       list.some(id=>!ENGRAVING_IDS.includes(id)))fail(label);
  };
  checkIds(e.owned,"刻印所有");
  checkIds(e.equipped,"刻印装備");
  if(e.equipped.length>engravingSlots(s.convergenceCount)||
     e.equipped.some(id=>!e.owned.includes(id)))fail("刻印装備条件");
  if(e.draft!==null){
    // Older lab-only drafts use the four original prototype IDs.
    if(s.mode==="lab"&&Array.isArray(e.draft)&&e.draft.every(id=>CONTENT.engravings.some(x=>x.id===id)))
      e.draft=null;
    else{
      checkIds(e.draft,"刻印仮装備");
      if(e.draft.length>engravingSlots(s.convergenceCount)||e.draft.some(id=>!e.owned.includes(id)))fail("刻印仮装備条件");
    }
  }
  if(!e.autoConverge||typeof e.autoConverge!=="object"||
      typeof e.autoConverge.enabled!=="boolean"||
      !Number.isSafeInteger(e.autoConverge.minSteps)||e.autoConverge.minSteps<1||e.autoConverge.minSteps>100||
      !validRewardThreshold(e.autoConverge.minReward)||
      !["ready","seconds","minutes","earned"].includes(e.autoConverge.mode)||
      !Number.isSafeInteger(e.autoConverge.intervalSeconds)||
        e.autoConverge.intervalSeconds<60||e.autoConverge.intervalSeconds>3600||
      !Number.isSafeInteger(e.autoConverge.intervalMinutes)||
        e.autoConverge.intervalMinutes<1||e.autoConverge.intervalMinutes>240||
      typeof e.autoConverge.targetRunOrbs!=="string"||
      !/^\d+(?:\.\d+)?(?:e\+?\d+)?$/i.test(e.autoConverge.targetRunOrbs)||
      A(e.autoConverge.targetRunOrbs).cmp(0)<=0||
      A(e.autoConverge.targetRunOrbs).e>999||
      !Number.isFinite(e.autoConverge.lastAt)||e.autoConverge.lastAt<0||e.autoConverge.lastAt>1e15)
    fail("自動収束設定");
  e.autoConverge.minReward=str(e.autoConverge.minReward);
  e.autoConverge.targetRunOrbs=str(e.autoConverge.targetRunOrbs);
  if(e.autoConverge.enabled&&!e.owned.includes(ENGRAVING_AUTO_CONVERGE_ID))fail("自動収束の未購入設定");
  if(e.autoConverge.minSteps>1&&!engravingConvergenceControl(s))fail("循環制御の取得状態");
  const b=s.boost;if(!b||!Number.isFinite(b.seconds)||b.seconds<0||!Array.isArray(b.upgrades)||b.upgrades.length!==5||b.upgrades.some(x=>!Number.isInteger(x)||x<0||x>10000))fail("BOOST");
  if(b.trialLevels===undefined)b.trialLevels=[0,0,0,0,0];
  if(!Array.isArray(b.trialLevels)||b.trialLevels.length!==5||
     b.trialLevels.some(lv=>!Number.isSafeInteger(lv)||lv<0))fail("BOOST試験強化");
  if(isCompact(s)){
    // DEC-20261224-001 migration chain: pre-v3.75 trial levels first map to
    // v3.75 levels (x2 for paths 0/1/4), then paths 0/1 convert once to
    // equivalent long-term levels. Balance, capacity/speed/efficiency levels,
    // selected multiplier and accounting are never changed by the conversion.
    const sourceVersion=b.pacingVersion;
    if(sourceVersion!==undefined&&sourceVersion!==1&&sourceVersion!==COMPACT_BOOST.version)
      fail("BOOST長期育成の移行元形式");
    if(sourceVersion===COMPACT_BOOST.version){
      const limits=COMPACT_BOOST.limits;
      if(b.trialLevels.some((lv,i)=>limits[i]!==null&&lv>limits[i]))fail("BOOST試験強化");
      const m=b.longtermMigration;
      if(!m||typeof m!=="object"||Array.isArray(m)||m.version!==1||
         m.decision!=="DEC-20261224-001"||
         !["new","v375","pre-v375"].includes(m.source)||
         !Number.isFinite(m.at)||m.at<0||m.at>1e15||
         !Array.isArray(m.previousLevels)||m.previousLevels.length!==2||
         m.previousLevels.some(lv=>!Number.isSafeInteger(lv)||lv<0||lv>COMPACT_BOOST.legacyLimits[0])||
         !Array.isArray(m.convertedLevels)||m.convertedLevels.length!==2||
         m.convertedLevels.some((lv,i)=>lv!==compactBoostEquivalentLevel(m.previousLevels[i]))||
         !(m.sourceChecksum===null||(typeof m.sourceChecksum==="string"&&/^[0-9a-f]{8}$/.test(m.sourceChecksum))))
        fail("BOOST長期育成の移行記録");
    }else{
      if(b.longtermMigration!==undefined)fail("BOOST長期育成の移行記録");
      const sourceLimits=sourceVersion===undefined?CONFIG.provisional.boostTrial.limits:
        [...COMPACT_BOOST.legacyLimits,COMPACT_BOOST.limits[2],COMPACT_BOOST.limits[3],COMPACT_BOOST.limits[4]];
      if(b.trialLevels.some((lv,i)=>lv>sourceLimits[i]))fail("BOOST試験強化");
      if(sourceVersion===undefined){
        // Equivalent levels preserve all earned rates, consumption, capacity and speed.
        b.trialLevels=b.trialLevels.map((lv,i)=>[0,1,4].includes(i)?lv*2:lv);
        b.selectedMultiplier=null;
      }
      const previousLevels=[b.trialLevels[0],b.trialLevels[1]];
      const convertedLevels=previousLevels.map(compactBoostEquivalentLevel);
      b.trialLevels[0]=convertedLevels[0];b.trialLevels[1]=convertedLevels[1];
      b.longtermMigration={version:1,decision:"DEC-20261224-001",
        source:sourceVersion===undefined?"pre-v375":"v375",
        at:Number.isFinite(context?.now)?context.now:Date.now(),
        previousLevels,convertedLevels,
        sourceChecksum:typeof context?.sourceChecksum==="string"&&/^[0-9a-f]{8}$/.test(context.sourceChecksum)?context.sourceChecksum:null};
      b.pacingVersion=COMPACT_BOOST.version;
    }
    if(!(b.selectedMultiplier===null||allowedBoostMultiplier(b.selectedMultiplier,boostMaxTimeMultiplier(s))))fail("BOOST倍率設定");
  }else{
    const limits=CONFIG.provisional.boostTrial.limits;
    if(b.trialLevels.some((lv,i)=>lv>limits[i]))fail("BOOST試験強化");
    if(b.pacingVersion!==undefined||b.selectedMultiplier!==undefined||b.longtermMigration!==undefined)fail("新経済BOOSTデータの混在");
  }
  if(s.mode==="lab"&&b.trialLevels.some(v=>v!==0))fail("通常BOOST強化のlab混在");
  if(typeof b.active!=="boolean")fail("BOOST状態");
  if(b.timeOnlyMigration===undefined){
    // BOOST-Q501: the old ON bit must never become an automatically active
    // time multiplier. Preserve that bit without guessing old mode semantics.
    b.timeOnlyMigration={version:1,at:s.lastWall,
      previousActive:b.active,source:"pre-v327"};
    b.active=false;
  }
  if(!b.timeOnlyMigration||typeof b.timeOnlyMigration!=="object"||
     b.timeOnlyMigration.version!==1||
     !Number.isFinite(b.timeOnlyMigration.at)||b.timeOnlyMigration.at<0||b.timeOnlyMigration.at>1e15||
     ![null,true,false].includes(b.timeOnlyMigration.previousActive)||
     !["new","pre-v327","legacy-v01-v30"].includes(b.timeOnlyMigration.source))
    fail("BOOST旧状態の保護");
  if(b.timeOnlyMigration.legacyUpgradeLevels!==undefined &&
     (!Array.isArray(b.timeOnlyMigration.legacyUpgradeLevels)||
      b.timeOnlyMigration.legacyUpgradeLevels.length!==5||
      b.timeOnlyMigration.legacyUpgradeLevels.some(x=>!Number.isInteger(x)||x<0||x>10000)))
    fail("BOOST旧強化Lvの保護");
  // Q470/502: historical normal-save booster investments are data, not active
  // test upgrades nor new official five-path levels. Only convert the raw
  // PRE-v327 shape; never silently accept invalid upgrades in new saves.
  if(s.mode==="normal"&&b.timeOnlyMigration.source==="pre-v327"&&
     b.timeOnlyMigration.legacyUpgradeLevels===undefined&&b.upgrades.some(x=>x!==0)){
    b.timeOnlyMigration.legacyUpgradeLevels=[...b.upgrades];
    b.upgrades=[0,0,0,0,0];
  }
  if(b.accounting===undefined)b.accounting=freshBoostAccounting();
  const ledger=b.accounting;
  if(!ledger||typeof ledger!=="object"||Array.isArray(ledger)||
     BOOST_ACCOUNT_KINDS.some(kind=>!Number.isFinite(ledger[kind])||ledger[kind]<0)||
     !Array.isArray(ledger.entries)||ledger.entries.length>BOOST_AUDIT_LIMIT||
     ledger.entries.some(x=>!x||!Number.isFinite(x.at)||x.at<0||x.at>1e15||
       !BOOST_ACCOUNT_KINDS.includes(x.kind)||!Number.isFinite(x.seconds)||x.seconds<=0||
       typeof x.note!=="string"||x.note.length>80||
       (x.interval!==undefined&&(!x.interval||typeof x.interval!=="object"||
         ["from","to","realSeconds","effectiveBoostSeconds","gameSeconds","multiplier"].some(k=>
           !Number.isFinite(x.interval[k])||x.interval[k]<0)||
         x.interval.to<x.interval.from||x.interval.multiplier<1))))fail("BOOST計算履歴");
  if(s.trial===undefined)s.trial={enabled:false};
  if(!s.trial||typeof s.trial!=="object"||Array.isArray(s.trial)||typeof s.trial.enabled!=="boolean")fail("検証設定");
  if(s.mode==="normal"&&s.trial.enabled)fail("試案設定が通常データへ混入しています");
  if(s.mode==="normal" && (u.receiptMode!==null||e.active.length||b.upgrades.some(x=>x!==0)))fail("検証専用値が通常データへ混入しています");
  if(!s.counters||!s.settings||!s.life)fail("基本情報");
  for(const key of ["taps","sourcePurchases","conversions","onlineSeconds","offlineSeconds"])if(!Number.isFinite(s.counters[key])||s.counters[key]<0)fail("カウンター");
  s.counters.orbsSpent=str(s.counters.orbsSpent);
  if(s.telemetry===undefined)s.telemetry=freshTelemetry();
  try{s.telemetry=validateTelemetry(s.telemetry);}catch(e){fail("統計履歴："+e.message);}
  if(!Array.isArray(s.events)||s.events.length>150||s.events.some(x=>!Number.isFinite(x.at)||typeof x.text!=="string"||x.text.length>500))fail("年表");
  if(!Array.isArray(s.achievements)||s.achievements.some(x=>typeof x!=="string"))fail("実績");
  const defaults=createState();
  s.settings={...defaults.settings,...Object.fromEntries(Object.entries(s.settings).filter(([k,v])=>k in defaults.settings&&typeof v===typeof defaults.settings[k]))};
  if(!["auto","scientific","exponent","zeros"].includes(s.settings.notation))s.settings.notation="auto";
  if(s.settings.bulkOrder==="expensive")s.settings.bulkOrder="grade";
  if(!["cheap","grade","auto","efficient"].includes(s.settings.bulkOrder))s.settings.bulkOrder="cheap";
  if(!["moment","sources","engraving"].includes(s.settings.existenceLastTab))s.settings.existenceLastTab="moment";
  if(!["existence","time","universe","life"].includes(s.settings.automationStage))s.settings.automationStage="existence";
  Object.assign(s.settings,cleanMomentPrefs(s.settings,MOMENT_IDS));
  // BOOST-Q469/499/500: verified legacy seconds may exceed the new cap.
  // Do not trim on decode, encode, save, restore or offline settlement.
  normalizeWeights(s);
  // Preserve previously purchased Sources as evidence of the old unlock.
  if(s.intro.complete && Object.values(s.sources).some(x=>x.level>0||x.plus>0||x.effects.length>0))s.time.unlocked=true;
  checkTimeUnlock(s,s.lastWall);
  if(isCompact(s))validateCompact(s);
  return s;
}

/** Apply a validated compact transaction once. Shared stage data is retained. */
function commitCompact(s,tx,now=Date.now()){
 const total=A(s.totalOrbs).add(tx.gained).toString(),spent=A(s.counters.orbsSpent).add(tx.spent).toString();
 const wasUnlocked=s.time.unlocked;
 s.compactEconomy=tx.data;
 Object.assign(s,tx.m);
 s.totalOrbs=total;s.counters.orbsSpent=spent;s.counters.sourcePurchases+=tx.sources;
 s.settings.automationEnabled=tx.c.settings.master;
 s.time.unlocked=tx.c.sourceUnlocked;
 if(!wasUnlocked&&s.time.unlocked)event(s,"《時》と《源》を解放した。",now);
 for(const q of tx.convergences){
  recordConvergence(s.telemetry,{at:now,reward:q.reward,steps:q.steps});
  achievement(s,"convergence","最初の通常収束を観測した。");
  event(s,"収束：存在 +"+q.reward,now);
 }
}
export function buyCompact(s,kind,id,mode=s.purchaseMode){
 if(!isCompact(s)||!s.intro.complete)return {ok:false,reason:"利用できません"};
 try{
  const quote=compactQuote(s,kind,id,mode);
  if(!quote.enabled)return {ok:false,reason:"資源不足または未解放"};
  const tx=executeCompact(s,c=>C.buy(c,id,quote.breakthrough?"1":mode));
  if(tx.result.count!==quote.count)return {ok:false,reason:"購入数が変化しました"};
  commitCompact(s,tx);return {ok:true,count:tx.result.count,cost:quote.cost};
 }catch(error){return {ok:false,reason:error.message};}
}
export function buyAllCompact(s,kind){
 if(!isCompact(s)||!s.intro.complete||!["moment","source","engraving"].includes(kind))return {ok:false,reason:"利用できません"};
 try{
  const tx=executeCompact(s,c=>C.own(c,"bulk")?C.buyAll(c,kind,c.settings.priority[kind]):{count:0});
  if(!tx.result.count)return {ok:false,reason:"購入対象がありません"};
  commitCompact(s,tx);return {ok:true,count:tx.result.count,spent:fromLog(tx.result.spent).toString()};
 }catch(error){return {ok:false,reason:error.message};}
}
export function configureCompact(s,key,value,kind){
 if(!isCompact(s))return {ok:false,reason:"新経済版専用"};
 try{const tx=executeCompact(s,c=>compactSetting(c,key,value,kind));commitCompact(s,tx);return {ok:true};}
 catch(error){return {ok:false,reason:error.message};}
}
