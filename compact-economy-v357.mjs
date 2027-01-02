// Compact campaign engine, derived from the approved independent playtest.
// Storage and later stages are supplied by the campaign adapter.
import {COMPACT_PACING as P} from "./balance-config.mjs";
function factory(){
// v3.79: raise output per level. Match reinvestment costs to avoid a runaway
// purchase loop. Keep the first tap, first moment purchases and source 01 entry.
const yieldScale=15, logScale=Math.log10(yieldScale);
// Smooth the first repeat purchases without changing the long-run curve.
const entryScale=[1,4,8,12].map(Math.log10);
const repeatPrice=l=>entryScale[l]??logScale;
// First pass only. Once the previous source reaches this level the next
// grade stays visible even after spending. An affordable grade can open earlier.
const sourceRevealLevel=14;
const observers=new WeakMap();
const observe=(s,fn,report)=>{observers.set(s,report);try{return fn();}finally{observers.delete(s);}};
const record=(s,key,value)=>observers.get(s)?.[key]?.(value);
const Z=-Infinity,lg=Math.log10,MAX=1e10,CAP=10000,LIM=Number.MAX_SAFE_INTEGER,marks=[25,50,100,150,250,400,600,800,1000,1250,1500,2000,2500,3000,3500,4000,5000,6000,7500,9000,10000];
const add=(a,b)=>a===Z?b:b===Z?a:Math.max(a,b)+Math.log1p(10**(-Math.abs(a-b)))/Math.LN10;
const sub=(a,b)=>b===Z?a:a<=b?Z:a+Math.log(-Math.expm1((b-a)*Math.LN10))/Math.LN10;
const sum=xs=>xs.reduce(add,Z),valid=x=>x===Z||Number.isFinite(x)&&Math.abs(x)<=MAX;
function parse(v){const m=String(v).trim().match(/^(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/i);if(!m)throw Error("正の数値を入力してください");const n=Number(m[1]),e=Number(m[2]||0),x=n===0?Z:lg(n)+e;if(!Number.isFinite(n)||!Number.isSafeInteger(e)||!valid(x))throw Error("数値範囲外");return x}
function fmt(x,ex=false,up=false){if(x===Z)return "0";if(!valid(x))return "範囲外";if(ex&&x< -3)return "0.001未満";if(!ex&&x<0)return up?"1":"1未満";if(x<=6){const n=10**x;return (ex?(up?Math.ceil(n*1000-1e-9)/1000:n):up?Math.ceil(n-1e-8):Math.floor(n+1e-8)).toLocaleString("ja-JP",{maximumFractionDigits:ex?3:0})}let e=Math.floor(x),k=(up?Math.ceil:Math.floor)(10**(x-e)*100+(up?-1e-8:1e-8));if(k>=1000){k=100;e++}return ex?(k/100).toFixed(2)+"e"+e:k+"e"+(e-2)}
const M=[["原初","基礎タップ獲得量",5],["干渉","タップ倍率",50],["連撃","コンボ倍率",300],["幸運","会心率",1000],["会心","会心倍率",4000],["反響","10タップごとの追加獲得",12000],["自律","自動タップ頻度",40000],["共鳴","源の生産をタップに加算",200000]];
const E=[["干渉の理","永続タップ倍率",.001,"growth","tap"],["源泉の理","永続源倍率",.001,"growth","source"],["存在の理","収束報酬増加",.001,"growth","reward"],["一括購入","一括購入解放",.05,"feature","bulk"],["自律の理","永続自動タップ",.025,"growth","autoTap"],["節約の理","購入費用軽減",.025,"growth","discount"],["源自動","毎秒MAX購入",.125,"feature","sourceAuto"],["刹那自動","毎秒MAX購入",.125,"feature","momentAuto"],["超越の理","源の成長鈍化を緩和",.025,"growth","transcend"],["継承の理","収束後の初期育成",.025,"growth","inherit"],["自動収束","時間・累計の2方式",.125,"feature","convergeAuto"],["刻印自動","毎秒MAX購入",.125,"feature","engravingAuto"]];
const eid=Object.fromEntries(E.map((x,i)=>[x[4],i])),el=(s,k)=>s.engraving[eid[k]]||0,own=(s,k)=>el(s,k)>0,eff=l=>l<=16?l:16*Math.sqrt(1+(l-16)/8);
const units=new Float64Array(CAP+1),prefix=new Float64Array(CAP+1),phase=new Float64Array(CAP+1);units[0]=prefix[0]=Z;let mi=0;
for(let l=1;l<=CAP;l++){units[l]=l===1?0:units[l-1]+lg(l<=100?1.020:l<=1000?1.022:1.024);prefix[l]=add(prefix[l-1],units[l]);if(marks[mi]===l)mi++;phase[l]=mi===marks.length?0:(l-(marks[mi-1]??1))/(marks[mi]-(marks[mi-1]??1))}
// DEC-20261126-012: separate the purchase curve from the original production basis.
const MOMENT_PRICE_RATE=P.momentPriceRate,ENGRAVING_PRICE_DIVISOR=P.engravingPriceDivisor;
// Compress the entry climb. Above Lv600 the original moment price curve takes over.
const momentUnit=[],momentSum=[];
for(let i=0;i<2;i++){
 const u=momentUnit[i]=[],p=momentSum[i]=[Z];
 for(let l=0;l<600;l++){
  const extra=Math.min(l,24+Math.max(0,l-24)*.30,(600-l)*.15)*lg(1.45/MOMENT_PRICE_RATE);
  u[l]=(i===0?repeatPrice(l):l===0?0:logScale)+l*lg(MOMENT_PRICE_RATE)+extra;
  p[l+1]=add(p[l],u[l]);
 }
}
const priceUnits=[new Float64Array(CAP+1),new Float64Array(CAP+1)],pricePrefix=[new Float64Array(CAP+1),new Float64Array(CAP+1)];
for(let k=0;k<2;k++){
 priceUnits[k][0]=pricePrefix[k][0]=Z;
 for(let l=1;l<=CAP;l++){
  const L=l-1,F=1+2*L/(L+100)*2000/(L+2000),H=.00008*Math.max(0,L-1500)/Math.LN10,B=k===0?1+4*Math.exp(-L/120):1.10;
  priceUnits[k][l]=(k===0?repeatPrice(L):logScale)+units[l]+lg(F*B)+H+P.sourcePriceBands.reduce((v,[start,rate])=>v+Math.max(0,L-start)*lg(rate),0);
  // Lv16 costs more than the next grade. Keep a positive slope until the
  // original late curve catches up. Price tables are independent of production.
  const start=k===0?5:1;
  if(l>start){
   const goal=logScale+lg(1.1)+(k===0?5.3:4)+lg(3);
   const ramp=priceUnits[k][start]+(goal-priceUnits[k][start])*(l-start)/(16-start);
   const tail=goal+Math.min(28,l-16)*lg(1.55)+Math.max(0,l-44)*lg(1.012);
   priceUnits[k][l]=Math.max(priceUnits[k][l],l<=16?ramp:tail);
  }
  pricePrefix[k][l]=add(pricePrefix[k][l-1],priceUnits[k][l]);
 }
}
const priceIndex=k=>k===0?0:1;
const base=k=>lg(15)+4*k+(k>0?1.3:0),discount=s=>1-.3*el(s,"discount")/(el(s,"discount")+20);
const freshPacing=()=>({version:1,moment0:0,sources:Array(30).fill(0),engraving:Array(12).fill(0)});
const fresh=()=>({version:1,pacing:freshPacing(),orbs:Z,runEarned:Z,existence:Z,lifetime:Z,sourceUnlocked:false,engravingUnlocked:false,moment:Array(8).fill(0),engraving:Array(12).fill(0),sources:Array.from({length:30},()=>({rank:-1,level:0})),front:-1,convergenceCount:0,combo:0,taps:0,lastManualAge:99,runAge:0,autoAge:0,autoCredit:0,alternate:false,settings:{master:true,moment:false,source:false,engraving:false,converge:false,priority:{moment:"grade",source:"grade",engraving:"cheap"},condition:"time",seconds:300,target:6}});
const factor=s=>Math.sqrt(1+2*(s.lifetime===Z?0:add(0,s.lifetime)*Math.LN10));
// The first source speeds up early reinvestment. No bonus on later cycles.
const earlyProductionLog=l=>lg(2)*Math.min(1,Math.max(0,(400-l)/250));
const sourcePenalty=l=>1+P.sourceOutputPenalty*Math.max(0,l-1)/(Math.max(0,l-1)+P.sourceOutputKnee);
const legacySource=(s,k)=>s.sources[k%30].rank===k?s.pacing.sources[k%30]:0;
// v3.82: independent from price curves. Linked taps already use the scaled production.
const tapStepScale=8*6*yieldScale;
const productionBonus=[lg(8),lg(5)];
const baseTap=(s,l)=>1+tapStepScale*(P.baseTapStep*l+(P.oldTapStep-P.baseTapStep)*Math.min(l,s.pacing.moment0));
function engraveMultiplier(s,k,l=el(s,k)){
 const old=k==="reward"?P.oldEngravingRewardScale:P.oldEngravingScale;
 const rate=k==="reward"?P.engravingRewardScale:P.engravingScale;
 return 1+rate*eff(l)+(old-rate)*eff(Math.min(l,s.pacing.engraving[eid[k]]));
}
function sourceOutput(s,k,l){if(!l)return Z;const beta=.00045/(1+.12*Math.sqrt(eff(el(s,"transcend"))));const W=(18+12*Math.exp(-(l-1)/80))*(1+.12*Math.log2(1+Math.floor(k/30)))*Math.exp(beta*(l-1))*sourcePenalty(l)/sourcePenalty(legacySource(s,k));const regular=logScale+(k===0?earlyProductionLog(l):0)+add(prefix[l]-lg(W),k>0?-lg(12):Z)-phase[l]*lg(2);
 const burst=priceUnits[priceIndex(k)][Math.min(15,l)]-lg(k===0?10:140)+Math.max(0,l-15)*lg(1.009);
 return productionBonus[priceIndex(k)]+base(k)+add(regular+lg(2),l>1?burst:Z)+lg(factor(s)*engraveMultiplier(s,"source"))}
function production(s){
 let total=Z;
 for(const x of s.sources)if(x.rank>=0)total=add(total,sourceOutput(s,x.rank,x.level));
 return total;
}
const critRate=s=>.65*s.moment[3]/(s.moment[3]+60),critMulti=s=>2+.16*Math.sqrt(s.moment[4]),echo=s=>1+.05*Math.sqrt(s.moment[5]),link=s=>.04*s.moment[7]/(s.moment[7]+100);
// Keep the retired slots in version 1 saves. They are neither purchasable
// nor prerequisites, even when an older save has a recorded level.
const retired=(kind,index)=>(kind==="moment"&&index===6)||(kind==="engraving"&&index===4);
const engravingOrder=E.flatMap((_,i)=>retired("engraving",i)?[]:[i]);
const interference=level=>1+.14*Math.sqrt(level);
const tapBase=s=>lg(baseTap(s,s.moment[0])*interference(s.moment[1])*factor(s)*engraveMultiplier(s,"tap"));
const comboFactor=(s,count=s.combo)=>1+.25*Math.sqrt(s.moment[2])*count/(count+20),linked=s=>link(s)>0?production(s)+lg(link(s)):Z;
// Preview the next manual input without advancing the combo or rolling a critical hit.
const nextCombo=s=>s.lastManualAge<=1.2?Math.min(LIM,s.combo+1):1;
const nextReflects=s=>s.moment[5]>0&&Math.min(LIM,s.taps+1)%10===0;
function nextTapPreview(s){
 const multiplier=comboFactor(s,nextCombo(s))*(nextReflects(s)?1+echo(s):1);
 return add(tapBase(s)+lg(multiplier*(1+critRate(s)*(critMulti(s)-1))),linked(s));
}
const expectedTap=s=>add(tapBase(s)+lg(1+critRate(s)*(critMulti(s)-1)),linked(s));
// Absolute tolerance in log10 space, bounded even for very large balances.
const covers=(balance,price)=>balance>=price||price-balance<=1e-13;
function earn(s,g){if(g===Z)return;const w=add(s.orbs,g),raw=add(s.runEarned,g);
 // Repeated log sums can undershoot one million by a few ulps. Only
 // normalize the run threshold, never credit a spendable balance.
 const r=raw<6&&covers(raw,6)?6:raw;
 if(!valid(w)||!valid(r))throw Error("資源範囲外");s.orbs=w;s.runEarned=r;record(s,"earned",g);if(r>=6)s.sourceUnlocked=true}
function tap(s,rng=Math.random){const reflected=nextReflects(s);s.combo=nextCombo(s);s.lastManualAge=0;s.taps=Math.min(LIM,s.taps+1);const critical=rng()<critRate(s);let g=tapBase(s)+lg(comboFactor(s)*(critical?critMulti(s):1)*(reflected?1+echo(s):1));g=add(g,linked(s));earn(s,g);return {gain:g,critical,reflected}}
function nextSource(s){const k=s.front+1,i=k%30,o=s.sources[i];if(!s.sourceUnlocked||base(k)+priceUnits[priceIndex(k)][CAP]>MAX)return null;return {kind:"source",i,rank:k,level:0,max:CAP,fresh:true,breakthrough:k>=30,ready:k<30||o.rank===k-30&&o.level===CAP}}
function cards(s,kind,{automatic=false}={}){if(kind==="source"){if(!s.sourceUnlocked)return [];const a=s.sources.flatMap((v,i)=>v.rank<0?[]:[{kind,i,rank:v.rank,level:v.level,max:CAP,ready:true}]);const n=nextSource(s);if(n&&(!automatic||!n.breakthrough))a.push(n);return a}if(!["moment","engraving"].includes(kind))return [];if(kind==="engraving"&&!s.engravingUnlocked)return [];const levels=s[kind],i=levels.findIndex((v,j)=>!v&&!retired(kind,j)),max=j=>kind==="engraving"&&E[j][3]==="feature"?1:LIM,a=levels.flatMap((v,j)=>v&&!retired(kind,j)?[{kind,i:j,rank:j,level:v,max:max(j),ready:true}]:[]);if(i>=0)a.push({kind,i,rank:i,level:0,max:max(i),fresh:true,ready:kind!=="moment"||i!==7||s.sourceUnlocked});return a}
const key=c=>c.kind+":"+(c.kind==="source"?c.rank:c.i),wallet=(s,k)=>k==="engraving"?s.existence:s.orbs,mod=(s,k)=>k==="engraving"?0:lg(discount(s));
function unit(s,c,l=c.level){if(l>=c.max)return Infinity;return mod(s,c.kind)+(c.kind==="source"?base(c.rank)+priceUnits[priceIndex(c.rank)][l+1]:c.kind==="moment"?lg(M[c.i][2])+(momentUnit[c.i===0?0:1][l]??(logScale+l*lg(MOMENT_PRICE_RATE))):lg(E[c.i][2])+P.engravingPricePower*lg(1+l/ENGRAVING_PRICE_DIVISOR))}
const fourthPowers=n=>{const a=BigInt(n);return a*(a+1n)*(2n*a+1n)*(3n*a*a+3n*a-1n)/30n};
function cost(s,c,n){if(!n)return Z;if(n===1)return unit(s,c);if(c.kind==="source"){const p=pricePrefix[priceIndex(c.rank)];return mod(s,c.kind)+base(c.rank)+sub(p[c.level+n],p[c.level]);}if(c.kind==="moment"){if(c.level<600){
 const m=Math.min(n,600-c.level),p=momentSum[c.i===0?0:1];
 const initial=mod(s,c.kind)+lg(M[c.i][2])+sub(p[c.level+m],p[c.level]);
 return n===m?initial:add(initial,cost(s,{...c,level:600},n-m));
}const d=Math.log(MOMENT_PRICE_RATE);return unit(s,c,c.level+n-1)+lg(-Math.expm1(-d*n)/(-Math.expm1(-d)))}return lg(E[c.i][2])+lg(Number(fourthPowers(BigInt(c.level)+BigInt(n)+3n)-fourthPowers(BigInt(c.level)+3n)))-P.engravingPricePower*lg(ENGRAVING_PRICE_DIVISOR)}
function bound(hi,p){let lo=0;while(lo<hi){const mid=lo+Math.ceil((hi-lo)/2);if(p(mid))lo=mid;else hi=mid-1}return lo}
function quote(s,c,mode="MAX",limit=c.max-c.level){if(!c.ready||c.level>=c.max)return {count:0,cost:Z};let n=Math.min(c.max-c.level,limit);if(mode==="1")n=Math.min(n,1);if(mode==="10")n=Math.min(n,10);if(mode==="NEXT")n=Math.min(n,c.kind==="source"?(marks.find(x=>x>c.level)??CAP)-c.level:Math.min(c.max-c.level,10-c.level%10));const count=bound(n,k=>covers(wallet(s,c.kind),cost(s,c,k)));return {count,cost:cost(s,c,count)}}
function debit(s,k,v){const w=wallet(s,k);if(!covers(w,v))throw Error("残高不足");s[k==="engraving"?"existence":"orbs"]=sub(w,v);if(k!=="engraving")record(s,"spent",v)}
function apply(s,c,n){if(!Number.isSafeInteger(n)||n<=0||c.level+n>c.max)throw Error("購入数が不正");const l=c.level+n;if(c.kind==="source"){record(s,"sources",n);if(c.fresh){if(c.rank!==s.front+1)throw Error("解放順");s.front=c.rank;s.pacing.sources[c.i]=0}s.sources[c.i]={rank:c.rank,level:l}}else s[c.kind][c.i]=l}
function buy(s,id,mode="MAX"){const c=cards(s,id.split(":")[0]).find(x=>key(x)===id);if(!c)return {count:0,cost:Z};const q=quote(s,c,mode);if(q.count){debit(s,c.kind,q.cost);apply(s,c,q.count)}return q}
function buyAll(s,k,priority="grade"){let count=0,spent=Z,iterations=0;for(;;){const w=wallet(s,k),a=cards(s,k,{automatic:true}).filter(c=>c.ready&&c.level<c.max&&covers(w,unit(s,c)));if(!a.length)break;a.sort(priority==="grade"?(x,y)=>y.rank-x.rank:(x,y)=>unit(s,x)-unit(s,y)||x.rank-y.rank);const c=a[0];if(priority==="cheap"&&iterations>=64&&a.length>1&&!c.fresh){const old=a.filter(x=>!x.fresh),next=a.find(x=>x.fresh),ceiling=next?Math.min(w,unit(s,next)):w;const evaluate=t=>{const ns=old.map(x=>bound(x.max-x.level,n=>{const u=unit(s,x,x.level+n-1);return u<=t&&(!next||u<unit(s,next))}));return {ns,v:sum(old.map((x,i)=>cost(s,x,ns[i])))}};let lo=unit(s,c)-1,hi=ceiling,best=evaluate(lo),v=evaluate(hi);if(covers(w,v.v))best=v;else for(let j=0;j<52;j++){const mid=lo+(hi-lo)/2;if(mid===lo||mid===hi)break;v=evaluate(mid);if(covers(w,v.v)){lo=mid;best=v}else hi=mid}if(best.ns.some(Boolean)){debit(s,k,best.v);old.forEach((x,i)=>{if(best.ns[i]){apply(s,x,best.ns[i]);count+=best.ns[i]}});spent=add(spent,best.v);iterations++;continue}}
let limit=c.max-c.level;if(priority==="cheap"){if(c.fresh)limit=1;else if(a[1])limit=Math.max(1,bound(limit,n=>unit(s,c,c.level+n-1)<unit(s,a[1])))}const q=quote(s,c,"MAX",limit);if(!q.count)throw Error("購入見積不一致");debit(s,k,q.cost);apply(s,c,q.count);spent=add(spent,q.cost);count+=q.count;iterations++}return {count,spent,iterations}}
// Invert the geometric sum, then check adjacent thresholds in log space.
// A fixed epsilon on the step count can pay early or miss large thresholds.
const stepGrowth=lg(1.2);
const thresholdLog=n=>lg(5e6)+sub(n*stepGrowth,0);
function convergenceQuote(s){
 if(s.runEarned<6)return {steps:0,reward:Z};
 let n=Math.max(1,Math.floor(add(0,s.runEarned-6+lg(.2))/stepGrowth));
 if(!covers(s.runEarned,thresholdLog(n)))n--;
 else if(covers(s.runEarned,thresholdLog(n+1)))n++;
 return {steps:n,reward:lg(.001*n*engraveMultiplier(s,"reward"))};
}
function converge(s){const q=convergenceQuote(s);if(!q.steps)return false;record(s,"convergence",q);record(s,"spent",s.orbs);s.existence=add(s.existence,q.reward);s.lifetime=add(s.lifetime,q.reward);s.engravingUnlocked=true;s.convergenceCount=Math.min(LIM,s.convergenceCount+1);s.orbs=s.runEarned=Z;s.moment.fill(0);s.pacing.moment0=0;s.pacing.sources.fill(0);s.sources=Array.from({length:30},()=>({rank:-1,level:0}));s.front=-1;const start=Math.floor(Math.sqrt(eff(el(s,"inherit"))));s.moment[0]=start;if(start&&s.sourceUnlocked){s.front=0;s.sources[0]={rank:0,level:Math.min(CAP,start)}}s.combo=s.taps=s.runAge=s.autoAge=s.autoCredit=0;s.lastManualAge=99;return true}
function advanceSourceGrade(s){
 // Do not dilute the next unlock by recycling the entire wallet into older grades.
 let count=0;
 while(s.front<29){
  const next=nextSource(s);
  if(!next)break;
  let target=next;
  if(!covers(s.orbs,unit(s,next))){
   if(s.front<0||s.sources[s.front].level>=sourceRevealLevel)break;
   target={kind:"source",rank:s.front,i:s.front,level:s.sources[s.front].level,max:CAP,ready:true};
  }
  const q=quote(s,target,"MAX",sourceRevealLevel-target.level);
  if(!q.count)break;
  debit(s,"source",q.cost);apply(s,target,q.count);count+=q.count;
  if(!target.fresh)break;
 }
 return count;
}
function automate(s){
 if(!s.settings.master)return;
 const on=k=>s.settings[k]&&own(s,k+"Auto");
 const saving=on("source")&&s.sourceUnlocked&&s.front<29;
 if(saving){
  // Before grade 30, save for a source first; spend the remainder on moments.
  const bought=s.settings.priority.source==="grade"?advanceSourceGrade(s):buyAll(s,"source","cheap").count;
  if(on("moment")&&bought)buyAll(s,"moment",s.settings.priority.moment);
 }else{
  const order=s.alternate?["source","moment"]:["moment","source"];
  s.alternate=!s.alternate;
  for(const k of order)if(on(k))buyAll(s,k,s.settings.priority[k]);
 }
 if(on("engraving"))buyAll(s,"engraving",s.settings.priority.engraving)
}
// Production and auto purchases use game seconds; auto-convergence uses
// online wall seconds. One convergence check per host advancement.
function tick(s,t,{sourceFactor=1,wallSeconds=t,skipConvergence=false}={}){
 if(!Number.isFinite(t)||t<0||t>1)throw Error("時間刻みが不正");if(!t)return;
 s.runAge+=t;s.lastManualAge+=t;if(s.lastManualAge>1.2)s.combo=0;
 const p=production(s);if(p!==Z)earn(s,p+lg(t*sourceFactor));
 s.autoCredit+=t;if(s.autoCredit>=1-1e-9){s.autoCredit=Math.max(0,s.autoCredit-1);automate(s)}
 if(!skipConvergence)autoConvergence(s,wallSeconds);
}
function autoConvergence(s,t){
 if(s.settings.master&&s.settings.converge&&own(s,"convergeAuto")&&s.convergenceCount>0){
  s.autoAge+=t;const due=s.settings.condition==="time"?s.autoAge+1e-9>=s.settings.seconds:covers(s.runEarned,s.settings.target);
  if(due&&convergenceQuote(s).steps)converge(s);
 }
}
function effect(s,c){const l=c.level,i=c.i;if(c.kind==="source")return fmt(sourceOutput(s,c.rank,l))+" / 秒";if(c.kind==="moment")return [fmt(lg(baseTap(s,l)))+" / 基礎タップ","×"+interference(l).toFixed(2),"最大 ×"+(1+.25*Math.sqrt(l)).toFixed(2),(100*critRate(s)).toFixed(1)+"%","×"+critMulti(s).toFixed(2),"10回ごと ×"+(l?1+echo(s):1).toFixed(2),"廃止",link(s).toFixed(4)+"秒分 / タップ"][i];const e=eff(l);switch(E[i][4]){case "tap":case "source":return "×"+engraveMultiplier(s,E[i][4],l).toFixed(3);case "reward":return "×"+engraveMultiplier(s,"reward",l).toFixed(3);case "discount":return "−"+((1-discount(s))*100).toFixed(2)+"%";case "transcend":return "鈍化係数 ÷"+(1+.12*Math.sqrt(e)).toFixed(3);case "inherit":return "初期 Lv."+Math.floor(Math.sqrt(e));case "autoTap":return "廃止";default:return l?"解放済み":"未取得"}}
// Pure card quote: no purchase, RNG, save or observer side effects.
function effectPreview(s,c,n){
 const l=c.level,after=l+n,i=c.i;
 const delta=(a,b,unit="",digits=3)=>{const d=b-a;if(!n)return "—";if(!d)return "0"+unit;const abs=Math.abs(d),v=Number(abs.toPrecision(digits));return (d>0?"+":"−")+v.toLocaleString("ja-JP",{maximumFractionDigits:12})+unit};
 const scalar=(fn,unit="",prefix="",suffix="")=>{const a=fn(l),b=fn(after);return {current:prefix+Number(a.toPrecision(4)).toLocaleString("ja-JP",{maximumFractionDigits:12})+suffix+unit,delta:delta(a,b,unit)}};
 const logDelta=(a,b,unit)=>{if(!n)return "—";if(a===b)return "0"+unit;return (b>a?"+":"−")+fmt(sub(Math.max(a,b),Math.min(a,b)))+unit};
 if(c.kind==="source"){
  const prev=c.fresh&&c.breakthrough?s.sources[i]:null,a=prev?sourceOutput(s,prev.rank,prev.level):sourceOutput(s,c.rank,l),b=n?sourceOutput(s,c.rank,after):a;
  return {current:fmt(a)+"/s",delta:logDelta(a,b,"/s")};
 }
 if(c.kind==="moment"){
  if(i===0){
   const a=baseTap(s,l),d=baseTap(s,after)-a,show=v=>v<=1e6?Number(v.toFixed(2)).toLocaleString("ja-JP"):fmt(lg(v));
   return {current:show(a)+"/tap",delta:n?"+"+show(d)+"/tap":"—"};
  }
  if(i===1)return scalar(interference,"","×");
  if(i===2)return scalar(v=>1+.25*Math.sqrt(v),"","最大×");
  if(i===3)return scalar(v=>65*v/(v+60),"%");
  if(i===4)return scalar(v=>2+.16*Math.sqrt(v),"","×");
  if(i===5)return scalar(v=>v?2+.05*Math.sqrt(v):1,"","×","/10回");
  if(i===6)return {current:"廃止",delta:"—"};
  return scalar(v=>.04*v/(v+100),"s/tap");
 }
 switch(E[i][4]){
  case "tap":case "source":return scalar(v=>engraveMultiplier(s,E[i][4],v),"","×");
  case "reward":return scalar(v=>engraveMultiplier(s,"reward",v),"","×");
  case "discount":return scalar(v=>30*v/(v+20),"%","軽減");
  case "transcend":return scalar(v=>1+.12*Math.sqrt(eff(v)),"","鈍化÷");
  case "inherit":return scalar(v=>Math.floor(Math.sqrt(eff(v))),"Lv");
  case "autoTap":return {current:"廃止",delta:"—"};
  default:return {current:l?"解放済":"未取得",delta:n?"解放":"—"};
 }
}
const encode=s=>JSON.stringify(s,(_,v)=>v===Z?null:v);
function decode(raw){const x=JSON.parse(raw),s=fresh(),lv=(v,m)=>Number.isSafeInteger(v)&&v>=0&&v<=m;if(x?.version!==1)throw Error("試験データ形式不正");for(const k of ["orbs","runEarned","existence","lifetime"]){const n=x[k]===null?Z:x[k];if(!valid(n))throw Error("資源不正");s[k]=n}if(!Array.isArray(x.moment)||x.moment.length!==8||x.moment.some(v=>!lv(v,LIM))||!Array.isArray(x.engraving)||x.engraving.length!==12||x.engraving.some((v,i)=>!lv(v,E[i][3]==="feature"?1:LIM)))throw Error("Lv不正");if(!Array.isArray(x.sources)||x.sources.length!==30||!Number.isSafeInteger(x.front)||x.front< -1||x.front>Math.floor(MAX/4)-100)throw Error("源不正");for(let i=0;i<30;i++){const v=x.sources[i],r=x.front<i?-1:i+30*Math.floor((x.front-i)/30);if(v?.rank!==r||!lv(v.level,CAP)||(r===-1)!==(v.level===0))throw Error("循環不正")}for(const k of ["sourceUnlocked","engravingUnlocked","alternate"]){if(typeof x[k]!=="boolean")throw Error("解放不正");s[k]=x[k]}if(!s.sourceUnlocked&&x.front>=0||!s.engravingUnlocked&&x.engraving.some(Boolean))throw Error("未解放資産");for(const k of ["convergenceCount","combo","taps"]){if(!lv(x[k],LIM))throw Error("履歴不正");s[k]=x[k]}for(const k of ["lastManualAge","runAge","autoAge","autoCredit"]){if(!Number.isFinite(x[k])||x[k]<0)throw Error("時間不正");s[k]=x[k]}s.moment=x.moment.slice();s.engraving=x.engraving.slice();s.sources=x.sources.map(v=>({...v}));s.front=x.front;
 // V3.74 and older saves get an immutable earned-effect baseline. New
 // purchases gain the retuned increment; run-local baselines reset on convergence.
 const p=x.pacing;
 if(p===undefined)s.pacing={version:1,moment0:s.moment[0],sources:s.sources.map(v=>v.level),engraving:s.engraving.slice()};
 else{
  if(!p||p.version!==1||!lv(p.moment0,s.moment[0])||!Array.isArray(p.sources)||p.sources.length!==30||p.sources.some((v,i)=>!lv(v,s.sources[i].level))||!Array.isArray(p.engraving)||p.engraving.length!==12||p.engraving.some((v,i)=>!lv(v,s.engraving[i])))throw Error("成長移行データ不正");
  s.pacing={version:1,moment0:p.moment0,sources:p.sources.slice(),engraving:p.engraving.slice()};
 }
 for(const k of ["master","moment","source","engraving","converge"]){if(typeof x.settings?.[k]!=="boolean")throw Error("設定不正");s.settings[k]=x.settings[k]}for(const k of ["moment","source","engraving"]){if(!["cheap","grade"].includes(x.settings?.priority?.[k]))throw Error("優先不正");s.settings.priority[k]=x.settings.priority[k]}if(!["time","earned"].includes(x.settings?.condition)||!Number.isFinite(x.settings.seconds)||x.settings.seconds<.1||!valid(x.settings.target)||x.settings.target===Z)throw Error("収束条件不正");s.settings.condition=x.settings.condition;s.settings.seconds=x.settings.seconds;s.settings.target=x.settings.target;return s}
function grant(s,k,v){const n=parse(v);if(k==="orbs")earn(s,n);else if(k==="existence"&&s.engravingUnlocked){const e=add(s.existence,n);if(!valid(e))throw Error("範囲外");s.existence=e}else throw Error("初回収束が必要です")}
return {Z,CAP,LIM,MAX,sourceRevealLevel,marks,M,E,eid,eff,el,own,add,sub,parse,fmt,fresh,encode,decode,earn,tap,tick,buy,buyAll,cards,key,quote,cost,unit,production,sourceOutput,expectedTap,nextTapPreview,covers,engravingOrder,convergenceQuote,converge,effect,effectPreview,observe,autoConvergence,factor,comboFactor}
}
export const G=factory();
