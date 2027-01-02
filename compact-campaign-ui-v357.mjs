import {C,unpack,fromLog,compactCardName,formatShardAmount} from "./compact-campaign-v357.mjs";
import {A,formatOrbAmount} from "./numbers.mjs";
const esc=x=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf=x=>x.toLocaleString("ja-JP");
// Display the upper bound of the canonical Amount, without binary-float ceil
// artifacts or decimal orb prices. Never use the display result for transactions.
export function compactOrbCost(value,notation="auto"){
 const n=A(value);if(!n.m)return "0";if(n.e<0)return "1";
 const [head,tail=""]=String(n.m).split("."),digits=BigInt(head+tail);
 const ceilAt=shift=>{if(shift>=0)return digits*10n**BigInt(shift);const d=10n**BigInt(-shift);return (digits+d-1n)/d;};
 if(n.e<6||n.e===6&&n.m===1)return nf(ceilAt(n.e-tail.length));
 let units=ceilAt(2-tail.length),exponent=n.e-2;
 if(units>=1000n){units=100n;exponent++;}
 const mark=notation==="exponent"?"E":notation==="zeros"?"×10^":"e";
 return String(units)+mark+(notation!=="zeros"&&exponent>=0?"+":"")+exponent;
}
export function compactCostLabel(kind,value,notation="auto"){
 return kind==="engraving"?formatShardAmount(value,{roundUp:true}):"オーブ"+compactOrbCost(value,notation);
}
// Visual icons use the same resource identity as the wallet. The full Japanese
// label remains in textContent, the accessible name and the tooltip.
export function patchCompactAmount(node,label){
 if(node.dataset.currencyLabel===label&&node.textContent===label)return;
 node.dataset.currencyLabel=label;
 const prefix=label.startsWith("+")?"+":"",raw=prefix?label.slice(1):label;
 const segments=raw.split("・").map(part=>part.match(/^(存在|かけら|オーブ)(.+)$/));
 if(segments.every(Boolean)){
  node.classList.add("compact-resource-amount");
  node.innerHTML=(prefix?'<span class="compact-amount-plus">+</span>':"")+segments.map((m,i)=>(i?'<span class="compact-resource-sr">・</span>':"")+'<span class="compact-amount-segment"><span class="compact-resource-glyph '+({存在:"existence",かけら:"shard",オーブ:"orb-cost"}[m[1]])+'" aria-hidden="true"></span><span class="compact-resource-sr">'+m[1]+'</span><span class="compact-amount-value">'+esc(m[2])+'</span></span>').join("");
 }else{
  node.classList.remove("compact-resource-amount");node.textContent=label;
 }
 node.title=label;node.setAttribute("aria-label",label);
}
export const compactKind=sub=>({moment:"moment",sources:"source",engraving:"engraving"})[sub];
const description=(k,c)=>k==="source"?"実質グレード "+nf(c.rank+1):(k==="moment"?C.M:C.E)[c.i][1];
const roleLabel=(k,c)=>k==="source"?"":k==="moment"?["基礎タップ","タップ倍率","コンボ","会心率","会心倍率","追加獲得","自動タップ","生産転写"][c.i]:["タップ倍率","源倍率","収束報酬","機能","","費用軽減","機能","機能","鈍化緩和","初期Lv","機能","機能"][c.i];
function rows(c,kind){return C.cards(c,kind).sort((a,b)=>a.rank-b.rank);}
function markup(row,kind){return '<article class="compact-campaign-card" data-compact-card="'+esc(C.key(row))+'" data-compact-card-kind="'+kind+'"><div class="compact-campaign-info"><div class="compact-campaign-name"><div class="compact-name-label"><strong data-c-name></strong><small data-c-role></small></div><small data-c-level></small><small data-c-meta></small></div><div class="compact-campaign-effects"><span data-c-effect></span><span data-c-delta></span></div></div><button type="button" class="compact-campaign-buy" data-compact-buy="'+esc(C.key(row))+'" data-compact-kind="'+kind+'"><strong data-c-cost></strong><small data-c-count></small></button></article>';}
const engravingBranches=[
 {name:"干渉・生産",color:"cyan",nodes:[0,1,8,9],offset:0},
 {name:"収束・費用",color:"violet",nodes:[2,5,10],offset:4},
 {name:"購入・自動化",color:"gold",nodes:[3,6,7,11],offset:7}
];
function engravingTree(c,cards){
 const nodes=engravingBranches.map(({name,color,nodes,offset})=>nodes.map((i,step)=>{
  const degrees=-150+(offset+step)*360/C.engravingOrder.length;
  const radians=degrees*Math.PI/180;
  const x=50+39*Math.cos(radians),y=50+39*Math.sin(radians);
  const row=cards.find(card=>card.i===i),owned=!!c.engraving[i];
  const shown=owned||!!row&&C.quote(c,row,"1").count>0;
  const sequence=C.engravingOrder.indexOf(i);
  const previous=C.engravingOrder[sequence-1];
  const caption=shown?C.E[i][0]:"？？？";
  const status=owned?"取得済み":shown?"購入可能":row?"次の解放":"未解放";
  const path=shown&&previous!==undefined?"。前提 "+C.E[previous][0]:"";
  return '<i class="engraving-ray" data-branch="'+color+'" aria-hidden="true" style="--angle:'+degrees+'deg"></i>'+
   '<button type="button" class="engraving-node" data-branch="'+color+'" data-engraving-jump="'+i+'" data-path="'+String(sequence+1).padStart(2,"0")+'"'+
   ' data-node-status="'+(owned?"owned":shown?"ready":row?"next":"locked")+'" style="--x:'+x.toFixed(2)+'%;--y:'+y.toFixed(2)+'%"'+
   ' aria-label="'+esc(name+"。"+caption+"。"+status+path)+'"'+(!row?" disabled":"")+'>'+
   '<span aria-hidden="true">'+(owned?"◆":shown?"✦":"◇")+'</span><small>'+esc(caption)+'</small></button>';
 }).join("")).join("");
 const owned=C.engravingOrder.filter(i=>c.engraving[i]).length;
 const history=c.engraving[4]?' <small>旧・自律の理 Lv.'+nf(c.engraving[4])+'（効果終了）</small>':"";
 return '<section class="engraving-atlas" aria-label="刻印スキルツリー"><div class="engraving-orbit">'+nodes+
  '<div class="engraving-core" style="--sweep:'+(360*owned/C.engravingOrder.length)+'deg"><strong>刻印</strong><small>'+owned+' / '+C.engravingOrder.length+'</small></div></div>'+
  '<div class="engraving-legend">'+engravingBranches.map(({name,color})=>'<span data-branch="'+color+'">'+name+'</span>').join("")+'</div><small class="engraving-order">番号順に解放</small>'+history+'</section>';
}
function jumpToEngraving(root,event){
 const node=event.target.closest("[data-engraving-jump]");
 if(!node)return;
 const card=root.querySelector('[data-compact-card="engraving:'+node.dataset.engravingJump+'"]');
 if(!card)return;
 card.scrollIntoView({block:"nearest"});
 const target=card.querySelector("button:not(:disabled)")??card;
 if(target===card)card.tabIndex=-1;
 target.focus({preventScroll:true});
 root.querySelector("[data-tree-target]")?.removeAttribute("data-tree-target");
 card.setAttribute("data-tree-target","");
}
function patchNextSourceProgress(list,c,cards,notation,blocked){
 const next=cards.find(row=>row.fresh&&!row.breakthrough&&row.ready);
 const affordable=next&&C.quote(c,next,"1").count>0;
 const previous=next&&next.rank>0?c.sources[next.rank-1]:null;
 const revealed=previous&&previous.level>=C.sourceRevealLevel;
 const showPrice=Boolean(affordable||revealed);
 const progress=list.querySelector("[data-next-source]");
 progress.hidden=!showPrice&&!previous;
 if(progress.hidden)return;
 const update=(selector,value)=>{
  const node=progress.querySelector(selector);
  if(node.textContent!==value)node.textContent=value;
 };
 const meter=progress.querySelector("progress");
 meter.hidden=!showPrice;
 progress.querySelector("[data-next-amounts]").hidden=!showPrice;
 update("[data-next-name]",showPrice?compactCardName("source",next):"次の源");
 const owned=C.own(c,"sourceAuto");
 const automatic=owned&&c.settings.master&&c.settings.source;
 let status;
 if(blocked)status="購入操作は現在停止しています";
 else if(!owned)status="源の自動購入は未解放";
 else if(!c.settings.master)status="自動化を一時停止中";
 else if(!c.settings.source)status="源の自動購入はオフ";
 else if(affordable)status="自動購入の実行待ち";
 else if(revealed)status="自動購入は次の源に備えて待機中";
 else status="自動購入は最新の源を優先中";
 let reason;
 if(showPrice){
  const price=C.unit(c,next);
  meter.value=affordable?100:Math.min(99,Math.floor(100*10**(c.orbs-price)));
  update("[data-next-wallet]",formatOrbAmount(fromLog(c.orbs),"floor",notation));
  update("[data-next-cost]",compactOrbCost(fromLog(price),notation));
  reason=affordable?"購入可能":"購入まで あと"+compactOrbCost(fromLog(C.sub(price,c.orbs)),notation)+"オーブ";
 }else{
  reason="最新の源 Lv."+nf(previous.level)+" / "+C.sourceRevealLevel+"で次の源を表示";
 }
 update("[data-next-reason]",reason);
 update("[data-next-note]",status);
 progress.querySelector("[data-next-manual]").hidden=blocked||!automatic||!revealed||affordable;
}
export function patchCompactCards(root,s,kind,blocked=false,_force=false,decoded=null){
 const c=decoded??unpack(s),cards=rows(c,kind),signature=kind+":"+cards.map(row=>C.key(row)+":"+(row.fresh?1:0)).join(",");
 const active=root.contains(document.activeElement)?document.activeElement?.dataset.compactBuy:null;
 let rebuilt=false;
 if(root.dataset.compactSignature!==signature||!root.querySelector("[data-compact-list]")){
  rebuilt=true;
  const top=root.dataset.compactSignature?.startsWith(kind+":")?root.scrollTop:0;
  root.innerHTML='<div class="compact-campaign-list" data-compact-list>'+(
    cards.map(x=>markup(x,kind)).join(""))+
    (!cards.length?'<div class="automation-empty">'+(kind==="engraving"?"初回収束で解放":"未解放")+'</div>':"")+'</div>';
  if(kind==="source"){
   root.insertAdjacentHTML("afterbegin",'<section class="next-source-progress" data-next-source aria-label="次の源の購入進捗" hidden><strong data-next-name></strong><div class="next-source-amounts" data-next-amounts><span>所持 <b data-next-wallet></b></span><span>初価 <b data-next-cost></b></span></div><progress max="100" aria-label="次の源の購入進捗"></progress><strong data-next-reason></strong><small data-next-note></small><small data-next-manual>手動購入で進捗が戻ることがあります</small></section>');
  }
  if(kind==="engraving"&&c.engravingUnlocked){
   root.insertAdjacentHTML("afterbegin",engravingTree(c,cards));
   root.querySelector(".engraving-atlas").addEventListener("click",event=>jumpToEngraving(root,event));
  }
  root.dataset.compactSignature=signature;root.scrollTop=top;
 }
 if(kind==="source")patchNextSourceProgress(root,c,cards,s.settings.notation,blocked);
 const byKey=new Map([...root.querySelectorAll("[data-compact-card]")].map(n=>[n.dataset.compactCard,n]));
 const set=(el,selector,value)=>{const n=el.querySelector(selector);if(n.textContent!==value)n.textContent=value;if(n.title!==value)n.title=value;};
 let ready=0;
 for(const row of cards){
  const node=byKey.get(C.key(row));if(!node)continue;
  const nextGrade=kind==="source"&&row.fresh&&!row.breakthrough&&row.rank>0;
  const unlockedByLevel=nextGrade&&c.sources[row.rank-1].level>=C.sourceRevealLevel;
  const visible=!row.fresh||row.ready&&(unlockedByLevel||C.quote(c,row,"1").count>0);
  const q=visible?C.quote(c,row,row.fresh&&row.breakthrough?"1":s.purchaseMode):{count:0};
  const done=row.level===row.max,feature=kind==="engraving"&&C.E[row.i][3]==="feature";
  const name=visible?compactCardName(kind,row):"？？？";
  const lv=visible?"Lv."+nf(row.level)+"/"+(kind==="source"?"10,000":feature?"1":"∞"):"？？？";
  const effect=visible?C.effectPreview(c,row,q.count):{current:"？？？",delta:"？？？"};
  const next=done||feature?null:kind==="source"?(row.fresh&&row.breakthrough?1:C.marks.find(v=>v>row.level)):Math.min(row.max,row.level+10-row.level%10);
  const meta=visible?(next==null?"—":"次 "+nf(next)):nextGrade?"前Lv"+C.sourceRevealLevel:"？？？";
  // Keep the progress strip inside the existing card. Never reveal a hidden target.
  const start=kind==="source"?(C.marks.filter(v=>v<=row.level).at(-1)??0):row.level-row.level%10;
  const percent=done?100:next>start?100*(row.level-start)/(next-start):0;
  const progress=visible&&!feature?percent.toFixed(2)+"%":"0%";
  if(node.style.getPropertyValue("--level-progress")!==progress)node.style.setProperty("--level-progress",progress);
  node.classList.toggle("compact-campaign-locked",!visible);
  set(node,"[data-c-name]",name);set(node,"[data-c-role]",visible?roleLabel(kind,row):"");set(node,"[data-c-level]",lv);set(node,"[data-c-effect]",effect.current);set(node,"[data-c-delta]",effect.delta);set(node,"[data-c-meta]",meta);
  const detail=visible?name+" "+lv+" "+(kind==="source"?"次の節目":feature?"":"次の購入境界")+" "+meta+" / "+description(kind,row)+" / "+effect.current+" → 増分 "+effect.delta:nextGrade?"前の源Lv"+C.sourceRevealLevel+"または初回費用到達で表示":"次の解放";
  if(node.title!==detail)node.title=detail;
  const treeNode=kind==="engraving"?root.querySelector('[data-engraving-jump="'+row.i+'"]'):null;
  if(treeNode){
   const status=row.level?"owned":visible?"ready":"next";
   if(treeNode.dataset.nodeStatus!==status){
    treeNode.dataset.nodeStatus=status;
    set(treeNode,"span",row.level?"◆":visible?"✦":"◇");
    set(treeNode,"small",name);
    const previous=C.engravingOrder[C.engravingOrder.indexOf(row.i)-1];
    const path=visible&&previous!==undefined?"。前提 "+C.E[previous][0]:"";
    treeNode.setAttribute("aria-label",name+"。"+(row.level?"取得済み":visible?"購入可能":"次の解放")+path);
   }
  }
  const b=node.querySelector("button");
  const disabled=!!(blocked||!visible||!q.count);if(b.disabled!==disabled)b.disabled=disabled;
  if(!b.disabled)ready++;
  const costLabel=!visible?"？？？":done?"—":compactCostLabel(kind,fromLog(q.count?q.cost:C.cost(c,row,1)),s.settings?.notation);
  const priceNode=node.querySelector("[data-c-cost]"),countNode=node.querySelector("[data-c-count]");
  patchCompactAmount(priceNode,costLabel);
  const countLabel=!visible?"？？？":done?"—":"×"+nf(q.count);
  set(node,"[data-c-count]",countLabel);
  const priceDetail=!visible?"？？？":done?"上限到達":q.count?"購入 "+nf(q.count)+"Lv・合計費用 "+costLabel:"購入可能 0Lv・次の1Lvの費用 "+costLabel;
  const label=visible?detail+" / "+(row.fresh&&row.breakthrough?"限界突破 / ":"")+priceDetail:"？？？。未解放。"+detail;
  if(priceNode.title!==priceDetail)priceNode.title=priceDetail;
  if(b.title!==label)b.title=label;
  const long=String(costLabel).replace(/存在|かけら|オーブ/g,"").length>11,wideCount=countLabel.length>11;
  if(priceNode.dataset.long!==String(long))priceNode.dataset.long=String(long);
  if(countNode.dataset.long!==String(wideCount))countNode.dataset.long=String(wideCount);
  if(b.getAttribute("aria-label")!==label)b.setAttribute("aria-label",label);
 }
 if(rebuilt&&active){const focused=byKey.get(active)?.querySelector("button");if(focused&&!focused.disabled)focused.focus({preventScroll:true});}
 return {ready,total:cards.length};
}
export const compactThresholdText=c=>c.settings.condition==="time"?String(c.settings.seconds):fromLog(c.settings.target).toString();
const autoKeys=["moment","source","engraving","converge"];
const autoOwned=(c,key)=>C.own(c,key==="converge"?"convergeAuto":key+"Auto");
// Describe saved choices without changing purchases or exposing locked controls.
export function compactPurchaseHint(c){
 if(!autoOwned(c,"moment")||!autoOwned(c,"source"))return "";
 if(!c.settings.master)return "一時停止中・個別設定は保持されます";
 if(!c.settings.source)return "放置で源を育てるには、源の自動購入をオン";
 if(c.sourceUnlocked&&c.front<29){
  const focus="源に集中・Lv14で次の源へ";
  return c.settings.moment?focus+"。残りで刹那を強化":focus;
 }
 if(!c.settings.moment)return "源に集中・タップ併用時は刹那もオンに";
 return "放置時は刹那をオフにすると源に集中できます";
}
export function compactConvergenceHint(c){
 if(!autoOwned(c,"converge"))return "";
 if(!c.settings.master||!c.settings.converge)return "周回で100万オーブ以上が必要";
 if(c.runEarned<6)return "周回100万オーブ待ち";
 if(c.settings.condition==="earned")return !C.covers(c.runEarned,c.settings.target)?"指定の周回獲得数待ち":"条件達成";
 return c.autoAge+1e-9<c.settings.seconds?"指定時間待ち":"条件達成";
}
export function compactAutomationHTML(s,blocked,decoded=null){
 const c=decoded??unpack(s),disabled=blocked?" disabled":"";
 const switchHTML=(key,on,locked=false)=>'<span class="automation-toggle"><input type="checkbox" role="switch" data-compact-auto="'+key+'" aria-label="'+(locked?"未解放の自動化":{moment:"刹那",source:"源",engraving:"刻印",converge:"自動収束"}[key])+'"'+(on?" checked":"")+(blocked||locked?" disabled":"")+'></span>';
 const options=(kind)=>[["cheap","安い順"],["grade","高グレード順"]].map(([k,v])=>'<option value="'+k+'"'+(c.settings.priority[kind]===k?" selected":"")+'>'+v+'</option>').join("");
 const row=(k,label)=>{
  const unlocked=C.own(c,k+"Auto");
  return '<div class="compact-campaign-auto-row"><strong>'+(unlocked?label:"？？？")+'</strong><select class="input-select" data-compact-priority="'+k+'" aria-label="'+(unlocked?label+"の購入順":"未解放の購入順")+'"'+(blocked||!unlocked?" disabled":"")+'>'+options(k)+'</select>'+switchHTML(k,c.settings[k],!unlocked)+'</div>';
 };
 const con=C.own(c,"convergeAuto"),cond=c.settings.condition;
 const target=compactThresholdText(c);
 const master='<section class="automation-overview"><label class="automation-master-line" title="個別設定を保持したまま自動化を一時停止・再開"><strong>全体自動化</strong><span class="automation-toggle automation-master-toggle"><input type="checkbox" role="switch" data-auto-master aria-label="全体自動化"'+(c.settings.master?" checked":"")+disabled+'></span></label></section>';
 return master+row("moment","刹那")+row("source","源")+
 (compactPurchaseHint(c)?'<div class="compact-strategy" data-purchase-hint>'+compactPurchaseHint(c)+'</div>':"")+row("engraving","刻印")+
 '<div class="compact-campaign-auto-row compact-converge-row"><strong>'+(con?"自動収束":"？？？")+'</strong>'+(con?'<small data-convergence-hint>'+compactConvergenceHint(c)+'</small>':"")+switchHTML("converge",c.settings.converge,!con)+'</div>'+
 (con?'<div class="compact-campaign-condition"><select class="input-select" data-compact-condition aria-label="収束条件"'+disabled+'><option value="time"'+(cond==="time"?" selected":"")+'>時間（秒）</option><option value="earned"'+(cond==="earned"?" selected":"")+'>周回獲得数</option></select><label class="compact-threshold-field"><input class="input-select" data-compact-threshold type="text" inputmode="'+(cond==="time"?"decimal":"text")+'" autocomplete="off" spellcheck="false" aria-label="'+(cond==="time"?"収束間隔（秒）":"収束までの当周回獲得オーブ")+'" title="'+(cond==="time"?"0.1秒以上":"正の数値・指数表記可")+'" value="'+esc(target)+'"'+disabled+'><span aria-hidden="true">'+(cond==="time"?"秒":"オーブ")+'</span></label></div>':"");
}

// Only rebuild on an actual structure change (unlock or condition kind).
// Keep focus and in-progress edits on passive refreshes; settings are saved
// solely by the existing change handlers.
export function patchCompactAutomation(root,s,blocked){
 const c=unpack(s),shape=autoKeys.map(k=>autoOwned(c,k)?1:0).join("")+":"+c.settings.condition;
 if(root.dataset.sub!=="auto-existence"||root.dataset.compactAutoShape!==shape||!root.querySelector("[data-auto-master]")){
  const active=root.contains(document.activeElement)?document.activeElement:null;
  const selector=active?.matches("[data-compact-condition]")?"[data-compact-condition]":active?.matches("[data-compact-threshold]")?"[data-compact-threshold]":null;
  const top=root.dataset.sub==="auto-existence"?root.scrollTop:0;
  root.innerHTML=compactAutomationHTML(s,blocked,c);
  root.dataset.sub="auto-existence";root.dataset.compactAutoShape=shape;root.scrollTop=top;
  if(selector){const n=root.querySelector(selector);if(n&&!n.disabled)n.focus({preventScroll:true});}
 }
 const set=(node,prop,value)=>{if(node&&node[prop]!==value)node[prop]=value;};
 set(root.querySelector("[data-purchase-hint]"),"textContent",compactPurchaseHint(c));
 set(root.querySelector("[data-convergence-hint]"),"textContent",compactConvergenceHint(c));
 const master=root.querySelector("[data-auto-master]");
 set(master,"checked",c.settings.master);set(master,"disabled",!!blocked);
 for(const k of autoKeys){
  const locked=!autoOwned(c,k),sw=root.querySelector('[data-compact-auto="'+k+'"]'),priority=root.querySelector('[data-compact-priority="'+k+'"]');
  set(sw,"checked",c.settings[k]);set(sw,"disabled",!!blocked||locked);
  set(priority,"value",c.settings.priority[k]);set(priority,"disabled",!!blocked||locked);
 }
 const condition=root.querySelector("[data-compact-condition]"),threshold=root.querySelector("[data-compact-threshold]");
 set(condition,"value",c.settings.condition);set(condition,"disabled",!!blocked);
 set(threshold,"disabled",!!blocked);
 if(threshold&&document.activeElement!==threshold)set(threshold,"value",compactThresholdText(c));
}
