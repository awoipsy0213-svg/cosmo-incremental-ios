import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {chromium} from "@playwright/test";
const port=process.env.KOTOWARI_V357_PORT||"8857";
const publicRoot=process.env.KOTOWARI_SMOKE_BASE_URL||"";
const base=publicRoot||"http://127.0.0.1:"+port+"/";
const server=publicRoot?null:spawn("python3",["-m","http.server",port,"--bind","127.0.0.1"],{stdio:"ignore"});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function checkChrome(page,context){
 const faults=await page.evaluate(async()=>{
  await document.fonts.ready;
  const errors=[],q=s=>document.querySelector(s),rect=n=>n.getBoundingClientRect();
  const visible=n=>n&&n.getClientRects().length&&getComputedStyle(n).visibility!=="hidden";
  const check=(n,key)=>{
   if(!visible(n))return;
   const r=rect(n);
   if(r.left< -1||r.right>innerWidth+1||r.top< -1||r.bottom>innerHeight+1)errors.push(key+" viewport "+[r.left,r.top,r.right,r.bottom,innerWidth,innerHeight].join(","));
   if(n.clientWidth&&n.scrollWidth>n.clientWidth+1)errors.push(key+" width "+n.scrollWidth+"/"+n.clientWidth);
   if(n.clientHeight&&n.scrollHeight>n.clientHeight+1)errors.push(key+" height "+n.scrollHeight+"/"+n.clientHeight);
   if(n.childElementCount===0&&n.textContent.trim()){
    const range=document.createRange();range.selectNodeContents(n);
    if(new Set([...range.getClientRects()].map(b=>Math.round(b.top))).size>1)errors.push(key+" wraps");
   }
  };
  const separate=(a,b,key)=>{
   if(!visible(a)||!visible(b))return;
   const x=rect(a),y=rect(b);
   if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1)errors.push(key+" overlap");
  };
  for(const sel of [".brand-mark",".brand-caption","#saveIndicator",".top-actions button",".common-info-copy small",".common-info-copy strong","#compactOrbBalance","#compactDpsToggle","#compactCombo strong","#boostQuickTime","#stageNav button[data-stage]","#purchaseCycle","#sheetHeading","#purchaseToolbar button"]){
   for(const n of document.querySelectorAll(sel))check(n,sel);
  }
  for(const [a,b] of [[".brand-mark",".brand-caption"],[".brand",".top-actions"],[".app-top","#commonInfoBar"],["#saveIndicator",".top-actions button"],["#compactDpsToggle",".compact-orb-balance"],["#compactCombo",".compact-orb-balance"],[".boost-quick-symbol","#boostQuickTime"],["#childTabs","#purchaseToolbar"]])separate(q(a),q(b),a+" "+b);
  for(const n of document.querySelectorAll(".common-info-item")){
   separate(n.querySelector("small"),n.querySelector("strong"),"HUD label");
   for(const icon of n.querySelectorAll(".shared-glyph,.compact-resource-glyph"))separate(icon,n.querySelector(".common-info-copy"),"HUD icon");
  }
  const mark=q(".brand-mark");
  if(visible(mark)&&Math.abs(rect(mark).top+rect(mark).height/2-rect(q(".app-top")).top-rect(q(".app-top")).height/2)>1)errors.push("mark off center");
  return errors;
 });
 assert.deepEqual(faults,[],context+" "+JSON.stringify(faults));
}
let browser;
try {
 let ready=false;for(let i=0;i<50;i++){try{if((await fetch(base)).ok){ready=true;break}}catch{}await pause(200)}
 assert.ok(ready);
 browser=await chromium.launch({headless:true});
 for(const width of [320,375,430]){
  const ctx=await browser.newContext({viewport:{width,height:812},serviceWorkers:"block"}),page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(base+"?dev=1");
  await page.waitForFunction(()=>window.KOTOWARI_DEBUG?.state()?.compactEconomy);
  assert.ok(await page.locator("#compactIncome").isHidden(),"income hidden during intro");
  assert.ok(await page.locator("#compactOrbHud").isHidden(),"wallet hidden during intro");
  await page.goto(base+"numbers.mjs");
  await page.evaluate(async()=>{
    const G=await import("./game.mjs"),S=await import("./save.mjs");
    const now=Date.now(),s=G.createState(now,"normal",true);
    s.intro.complete=true;s.intro.touches=8;G.addOrbs(s,"1e200");G.converge(s);
    for(let i=0;i<12;i++)if(i!==4)if(!G.buyCompact(s,"engraving","engraving:"+i,"1").ok)throw Error("fixture engraving "+i);
    G.addOrbs(s,"1e120");s.boost.seconds=604800;s.boost.trialLevels=[20,20,22,8,32];s.settings.confirmMaxPurchase=false;s.settings.confirmBulkPurchase=false;
    localStorage.setItem(S.KEYS.compact,S.encode(s,"fixture"));
    localStorage.setItem(S.KEYS.normal,S.encode(G.createState(now,"normal"),"old"));
  });
  const {constellation}=await import("../geometry.mjs");
  const streams=constellation(1,3,0,-1);
  assert.ok(streams.length>constellation(1,1,0,-1).length);
  const galaxy=constellation(2,0,3,1);
  assert.deepEqual(Array.from(galaxy).filter((v,i)=>i%7===6&&v<0),[-21,-32,-21]);
  for(const points of [streams,galaxy,constellation(3,0,0,-1)]){
    assert.equal(points.length%7,0);
    assert.ok(points.every(Number.isFinite));
  }
  const old=await page.evaluate(async()=>localStorage.getItem((await import("./save.mjs")).KEYS.normal));
  await page.goto(base+"?compact=1&dev=1");
  await page.waitForFunction(()=>window.KOTOWARI_DEBUG?.state()?.compactEconomy);
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","moment"));
  assert.equal(await page.locator("#buildLabel").textContent(),"3.84");
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("organizer","boost"));
  assert.match(await page.locator("[data-boost-remaining]").textContent(),/7日/);
  await page.locator('[data-boost-set="2"]').click();
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.selectedMultiplier),2);
  const audit=page.locator(".boost-audit");
  await audit.locator("summary").click();
  await pause(2200);
  assert.equal(await audit.evaluate(el=>el.open),true,"transaction history survives redraw");
  await audit.locator("summary").click();
  const speed=page.locator("#boostSpeedInput");
  await speed.fill("37");await page.locator("[data-boost-custom-apply]").click();
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.selectedMultiplier),37);
  for(const value of ["61","100","10.5","max","9",""]){
   await speed.fill(value);await page.locator("[data-boost-custom-apply]").click();
   assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.selectedMultiplier),37);
  }
  await speed.fill("６０");await speed.press("Enter");
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.selectedMultiplier),60);
  await page.locator('#sheetBody [data-action="toggle-boost"]').click();
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.active),true);
  await page.locator('#sheetBody [data-action="toggle-boost"]').click();
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.active),false);
  // Every BOOST operation keeps a real, stable touch target on small displays.
  const boostControls=page.locator(".boost-speed-presets button, .boost-speed-input button, #boostSpeedInput, .boost-status-card > .wide-button");
  assert.equal(await boostControls.count(),7);
  assert.ok(await boostControls.evaluateAll(nodes=>nodes.every(n=>{
    const r=n.getBoundingClientRect();return r.height>=44&&r.width>=44&&r.left>=0&&r.right<=innerWidth+1;
  })),"BOOST touch targets fit the viewport "+width);
  await page.locator('[data-boost-set="max"]').click();
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().boost.selectedMultiplier),null);
  assert.equal(await page.locator('[data-boost-set="max"]').getAttribute("aria-pressed"),"true");
  await page.locator('[data-boost-set="2"]').click();
  assert.equal(await page.locator('[data-boost-set="2"]').getAttribute("aria-pressed"),"true");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","moment"));

  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).colorScheme),"dark");
  assert.match(await page.locator("[data-main-convergence-reward]").textContent(),/かけら|存在/);
  assert.ok(await page.locator("#compactOrbHud").isVisible());
  assert.equal(await page.locator("#compactShardWallet").count(),0);
  assert.ok(await page.locator(".world-matrix").isHidden());
  assert.ok(await page.locator(".matrix-spark").first().isHidden());
  assert.equal(await page.locator("#compactOrbBalance").textContent(),await page.locator("#primaryValue").textContent());
  assert.equal(await page.locator("[data-common-value=existence]").evaluate(el=>el.parentElement.querySelector("small").textContent),"存在");
  assert.doesNotMatch(await page.locator("[data-common-value=existence]").evaluate(el=>el.closest("button").title),/かけら/);
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("organizer","settings"));
  await page.locator("[data-compact-theme]").selectOption("light");
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).colorScheme),"light");
  assert.ok(await page.locator("#compactOrbHud").isHidden(),"wallet hidden in settings");
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","moment"));
  assert.ok(await page.locator("#compactOrbHud").isVisible());
  assert.equal((await page.locator("[data-compact-card]").first().boundingBox()).height,50);
  assert.equal((await page.locator("[data-compact-buy]").first().boundingBox()).height,44);
  await checkChrome(page,"light "+width);
  await page.evaluate(()=>window.KOTOWARI_DEBUG.save());
  await page.reload();await page.waitForFunction(()=>window.KOTOWARI_DEBUG?.state()?.compactEconomy);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).colorScheme),"light");
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("organizer","settings"));
  await page.locator("[data-compact-theme]").selectOption("dark");
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body).colorScheme),"dark");
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","moment"));
  assert.equal(await page.locator("#heroSigil").textContent(),"");
  assert.ok(await page.locator("#heroSigil").isHidden());
  assert.ok(await page.locator("#compactIncome").isHidden());
  await checkChrome(page,"dark "+width);
  await page.evaluate(()=>document.documentElement.style.setProperty("--safe-top","47px"));
  await checkChrome(page,"inset "+width);
  await page.evaluate(()=>document.documentElement.style.removeProperty("--safe-top"));
  const orbBox=await page.locator("#compactOrbBalance").boundingBox();
  await page.locator("#compactDpsToggle").click();
  assert.equal(await page.locator("#compactDpsToggle").getAttribute("aria-expanded"),"true");
  assert.deepEqual(await page.locator("#compactOrbBalance").boundingBox(),orbBox);
  assert.ok(await page.locator("#compactTapIncome").isVisible(),"tap income visible in DPS");
  assert.ok(await page.locator("#compactSourceIncome").isHidden());
  assert.ok(await page.locator("#compactSourceIncome").isHidden(),"no source income before a productive source is acquired");
  assert.notEqual(await page.locator("#compactTapIncome strong").textContent(),"0");
  assert.equal(await page.locator("[data-compact-card]").count(),1);
  assert.ok(await page.locator("#bulkScopeButton").isHidden());
  // Mode changes update existing cards instead of remounting the list.
  await page.evaluate(()=>{window.__stableCard=document.querySelector("[data-compact-card]");window.__stableTab=document.querySelector("[data-child=moment]");window.__stableStat=document.querySelector("#stageResourceList .stage-stat");});
  for(let i=0;i<4;i++){
    await page.locator("#purchaseCycle").click();
    assert.ok(await page.evaluate(()=>window.__stableCard===document.querySelector("[data-compact-card]")&&window.__stableTab===document.querySelector("[data-child=moment]")&&window.__stableStat===document.querySelector("#stageResourceList .stage-stat")),"stable card, tab and unchanged HUD nodes");
  }
  assert.equal(await page.locator("#purchaseCycle").textContent(),"MAX");
  assert.equal(await page.locator("[data-c-role]").first().textContent(),"基礎タップ");
  assert.match(await page.locator("[data-compact-buy]").first().getAttribute("aria-label"),/基礎タップ獲得量/);
  // Compare every displayed purchase quote against the real transaction quote.
  const checkQuotes=async kind=>{
    const result=await page.evaluate(async kind=>{
      const G=await import("./game.mjs"),U=await import("./compact-campaign-ui-v357.mjs"),C=await import("./compact-campaign-v357.mjs"),s=window.KOTOWARI_DEBUG.state(),c=C.unpack(s);
      return [...document.querySelectorAll("[data-compact-card]")].every(n=>{
        const b=n.querySelector("[data-compact-buy]"),price=n.querySelector("[data-c-cost]"),count=n.querySelector("[data-c-count]");
        if(n.classList.contains("compact-campaign-locked"))return price.textContent==="？？？"&&count.textContent==="？？？"&&!price.querySelector(".compact-resource-glyph");
        const row=C.C.cards(c,kind).find(r=>C.C.key(r)===b.dataset.compactBuy);
        if(row.level===row.max)return price.textContent==="—"&&count.textContent==="—";
        const q=G.compactQuote(s,kind,b.dataset.compactBuy,s.purchaseMode);
        const expected=U.compactCostLabel(kind,q.count?q.cost:C.fromLog(C.C.cost(c,row,1)),s.settings.notation);
        return price.textContent===expected&&count.textContent==="×"+q.count.toLocaleString("ja-JP")&&price.title.includes(expected)&&b.title.includes(expected);
      });
    },kind);
    assert.ok(result,"price and count must match current transaction quote for "+kind);
  };
  for(let i=0;i<4;i++){await checkQuotes("moment");await page.locator("#purchaseCycle").click();}
  // Exercise fully populated compact readouts without changing the save.
  const clipped=await page.evaluate(()=>{
    const row=document.querySelector('[data-compact-card]').cloneNode(true);
    const faults=[];
    const parent=document.querySelector('[data-compact-list]');
    parent.appendChild(row);
    try{
      for(const kind of ["source","moment","engraving"]){
        row.dataset.compactCardKind=kind;
        const source=kind==="source";
        const sample={name:source?"エルネ":kind==="moment"?"原初":"干渉の理",role:source?"":"基礎タップ",
          level:source?"Lv.9,999/10,000":"Lv.3,500/∞",meta:source?"次 10,000":"次 3,510",
          effect:source?"1.23e+108/s":"89,251/tap",delta:source?"+1.23e+105/s":"+25,500/tap",count:"×10,000"};
        for(const [k,v] of Object.entries(sample))row.querySelector("[data-c-"+k+"]").textContent=v;
        const card=row.getBoundingClientRect(),buy=row.querySelector("button").getBoundingClientRect();
        if(card.height!==50||buy.height<44||buy.right>card.right+1||card.right>innerWidth+1)faults.push(kind+" bounds");
        for(const k of ["name","level","meta","effect","delta","count"]){
          const node=row.querySelector("[data-c-"+k+"]");
          if(!node.clientWidth||node.scrollWidth>node.clientWidth+1||node.getBoundingClientRect().right>buy.right+1)
            faults.push([kind,k,node.clientWidth,node.scrollWidth]);
        }
      }
    }finally{row.remove()}
    return faults;
  });
  assert.deepEqual(clipped,[],"compact layout "+width+" "+JSON.stringify(clipped));
  const coins=page.locator("[data-c-cost] .compact-resource-glyph.orb-cost");
  assert.ok(await coins.count()>0);
  assert.ok(await coins.evaluateAll(nodes=>nodes.every(n=>{
    const icon=n.getBoundingClientRect(),price=n.closest("[data-c-cost]").getBoundingClientRect();
    return icon.width>0&&icon.left>=price.left-1&&icon.right<=price.right+1&&icon.top>=price.top-1&&icon.bottom<=price.bottom+1;
  })),"orb icons stay inside their prices");

  assert.ok(await page.locator(".compact-shared-existence").isVisible());
  assert.ok(await page.locator(".common-info-item").first().locator(".shared-glyph").isHidden());
  await page.locator("[data-compact-buy]").first().click();
  assert.ok(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.moment[0]>3000));
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","engraving"));
  assert.equal(await page.locator("[data-engraving-jump]").count(),11);
  assert.equal(await page.locator("[data-engraving-jump='4']").count(),0);
  await page.locator("[data-engraving-jump='0']").click();
  assert.ok(await page.locator("[data-compact-card='engraving:0']").evaluate(el=>el.contains(document.activeElement)));
  assert.equal(await page.locator("[data-compact-card]").count(),11);
  assert.ok(await page.locator("[data-c-cost] .compact-resource-glyph").count()>0,"engraving uses resource icons");
  assert.deepEqual(await page.locator("[data-compact-card]").evaluateAll(nodes=>nodes.map(n=>n.dataset.compactCard)),
   [0,1,2,3,5,6,7,8,9,10,11].map(i=>"engraving:"+i),"cards follow the numbered unlock path");
  assert.equal(await page.locator("[data-tree-target]").getAttribute("data-compact-card"),"engraving:0");
  await checkQuotes("engraving");
  await checkChrome(page,"engraving "+width);
  for(const card of await page.locator("[data-compact-card]").all()){
    const box=await card.boundingBox();assert.ok(box&&Math.abs(box.height-50)<=1,"50px fixed card "+width);
    const btn=await card.locator("button").boundingBox();assert.ok(btn&&btn.height>=44&&btn.width>=44,"44px touch target "+width);
    assert.equal(await card.locator("[data-c-delta]").count(),1);
    assert.equal(await card.locator(".compact-campaign-info > *").count(),2);
  }
  // Check the first manual source purchase before turning on auto-buy.
  // Even a brief checkbox interaction can cross the next game-second boundary.
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("time","flow"));
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().time.unlocked),true);
  assert.ok(await page.locator("#compactIncome").isHidden(),"existence rates must not leak into time");
  assert.ok(await page.locator("#compactOrbHud").isHidden(),"shards must not leak into time");
  assert.ok(await page.locator(".time-hex-core-symbol").isHidden());
  assert.equal(await page.locator(".time-hex-node").count(),6);
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","sources"));
  assert.equal(await page.locator("[data-compact-card]").count(),1);
  await checkQuotes("source");
  await checkChrome(page,"source "+width);
  // The source wait explanation must follow the actual purchase state at a narrow width.
  await page.evaluate(async()=>{
    const U=await import("./compact-campaign-ui-v357.mjs");
    const {C}=await import("./compact-campaign-v357.mjs");
    const c=C.fresh();
    c.sourceUnlocked=true;c.front=0;c.sources[0]={rank:0,level:13};
    c.engraving[C.eid.sourceAuto]=1;c.engravingUnlocked=true;c.settings.source=true;
    const panel=document.createElement("div");
    document.body.append(panel);
    const view={purchaseMode:"1",settings:{notation:"auto"}};
    const render=(blocked=false)=>U.patchCompactCards(panel,view,"source",blocked,false,c);
    const note=()=>panel.querySelector("[data-next-note]").textContent;
    const label=()=>panel.querySelector("[data-next-reason]").textContent;
    const prices=()=>panel.querySelector("[data-next-amounts]");
    const result=[];
    try{
     render();result.push([prices().hidden,label(),note()]);
     c.sources[0].level=14;render();result.push([prices().hidden,label(),note()]);
     c.orbs=C.unit(c,C.cards(c,"source").find(x=>x.fresh));render();result.push([label(),note()]);
     c.orbs=C.Z;c.settings.master=false;render();result.push([label(),note()]);
     c.settings.master=true;c.settings.source=false;render();result.push(note());
     render(true);result.push(note());
    }finally{panel.remove()}
    window.__sourceWaitCases=result;
  });
  const wait=await page.evaluate(()=>window.__sourceWaitCases);
  assert.equal(wait[0][0],true);
  assert.match(wait[0][1],/Lv\.13 \/ 14/);
  assert.match(wait[0][2],/最新の源を優先/);
  assert.equal(wait[1][0],false);
  assert.match(wait[1][1],/あと.+オーブ/);
  assert.match(wait[1][2],/次の源に備えて待機/);
  assert.deepEqual(wait[2],["購入可能","自動購入の実行待ち"]);
  assert.match(wait[3][1],/一時停止/);
  assert.match(wait[4],/オフ/);
  assert.match(wait[5],/操作は現在停止/);

  const nextSourceProgress=page.locator("[data-next-source]");
  assert.ok(await nextSourceProgress.isVisible(),"affordable first source appears in the progress summary");
  assert.equal(await nextSourceProgress.locator("progress").evaluate(el=>el.value),100);
  assert.ok(await nextSourceProgress.evaluate(el=>{
   const rect=el.getBoundingClientRect();
   return rect.left>=0&&rect.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1;
  }),"source progress fits mobile width");

  await page.locator("[data-compact-buy]").first().click();
  await page.waitForFunction(()=>!document.querySelector("#compactSourceIncome").hidden);
  assert.ok(await page.locator("#compactIncome").isHidden(),"stage change closes DPS");
  await page.locator("#compactDpsToggle").click();
  assert.ok(await page.locator("#compactSourceIncome").isVisible(),"source income visible after purchase");
  assert.equal(await page.locator("[data-c-name]").first().textContent(),"エルネ");
  const order=await page.locator("[data-compact-card]").evaluateAll(cards=>cards.map(card=>Number(card.dataset.compactCard.split(":")[1])));
  assert.deepEqual(order,[...order].sort((a,b)=>a-b));
  assert.notEqual(await page.locator("#compactSourceIncome strong").textContent(),"0");
  assert.ok(await page.locator("[data-compact-card] [data-c-level]").last().textContent().then(v=>v.includes("/10,000")));
  assert.ok(await page.locator("[data-compact-card] [data-c-effect]").last().textContent().then(v=>v.endsWith("/s")));
  assert.ok(await page.locator("[data-compact-card] [data-c-delta]").last().count());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("automation","auto-existence"));
  assert.equal(await page.locator("[data-compact-auto]").count(),4);
  const hint=page.locator("[data-purchase-hint]");
  assert.ok(await hint.evaluate(n=>n.scrollWidth<=n.clientWidth));
  await page.locator('[data-compact-auto="source"]').check();
  assert.match(await hint.textContent(),/源に集中/);
  // Wait for an actual automatic purchase instead of assuming a tick cannot occur.
  await page.waitForFunction(()=>window.KOTOWARI_DEBUG.state().compactEconomy.front>0,null,{timeout:10000});
  await page.locator('[data-compact-auto="source"]').uncheck();
  await page.locator("[data-auto-master]").uncheck();
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.master),false);
  // Master switch preserves individual settings and the same DOM controls.
  const master=page.locator("[data-auto-master]"),auto=page.locator('[data-compact-auto="moment"]'),priority=page.locator('[data-compact-priority="moment"]');
  const threshold=page.locator("[data-compact-threshold]"),condition=page.locator("[data-compact-condition]");
  await page.evaluate(()=>{window.__autoMaster=document.querySelector("[data-auto-master]");window.__autoPriority=document.querySelector('[data-compact-priority="moment"]');});
  await auto.check();await priority.selectOption("cheap");
  assert.ok(await page.evaluate(()=>window.__autoMaster===document.querySelector("[data-auto-master]")&&window.__autoPriority===document.querySelector('[data-compact-priority="moment"]')));
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.master),false);
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.moment),true);
  await threshold.fill("0.01");await threshold.press("Tab");
  assert.equal(await threshold.inputValue(),"300");
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.seconds),300);
  await threshold.fill("12.5");await threshold.press("Tab");
  assert.equal(await threshold.inputValue(),"12.5");
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.seconds),12.5);
  await condition.selectOption("earned");
  assert.equal(await threshold.getAttribute("inputmode"),"text");
  assert.equal(await page.locator(".compact-threshold-field span").textContent(),"オーブ");
  await threshold.fill("1e8");await threshold.press("Tab");
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.target),8);
  await threshold.fill("0");await threshold.press("Tab");
  assert.equal(await threshold.inputValue(),"1e8");
  await condition.selectOption("time");
  assert.equal(await threshold.inputValue(),"12.5");
  assert.equal(await page.locator(".compact-threshold-field span").textContent(),"秒");
  await threshold.fill("12.");
  await page.waitForTimeout(1800);
  assert.equal(await threshold.inputValue(),"12.");
  await threshold.fill("12.5");await threshold.press("Tab");
  await master.check();await master.uncheck();
  assert.ok(await auto.isChecked());
  assert.equal(await priority.inputValue(),"cheap");
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.settings.moment),true);

  await page.evaluate(()=>window.KOTOWARI_DEBUG.save());
  await page.reload();await page.waitForFunction(()=>window.KOTOWARI_DEBUG?.state()?.compactEconomy);
  assert.ok(await page.evaluate(()=>window.KOTOWARI_DEBUG.state().compactEconomy.moment[0]>3000));
  await page.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","sources"));
  assert.ok(await page.locator("#compactIncome").isHidden(),"DPS starts closed after reload");
  await page.locator("#compactDpsToggle").click();
  assert.ok(await page.locator("#compactSourceIncome").isVisible(),"production persists on reload");
  assert.equal(await page.evaluate(async()=>localStorage.getItem((await import("./save.mjs")).KEYS.normal)),old);
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 // Independent exact-boundary fixture. Route through the real settings UI.
 {
  const ctx=await browser.newContext({viewport:{width:375,height:812},serviceWorkers:"block"}),page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  await page.goto(base+"numbers.mjs");
  await page.evaluate(async()=>{
   const G=await import("./game.mjs"),S=await import("./save.mjs"),M=await import("./compact-campaign-v357.mjs");
   const now=Date.now(),s=G.createState(now,"normal",true);
   s.intro.complete=true;s.intro.touches=8;G.addOrbs(s,"1000000");
   const c=M.unpack(s);c.existence=M.C.parse(".999");c.lifetime=c.existence;c.convergenceCount=1;c.engravingUnlocked=true;
   Object.assign(s,M.mirrors(c),{compactEconomy:M.pack(c)});
   s.settings.confirmConvergence=false;s.settings.reducedMotion=true;
   localStorage.setItem(S.KEYS.compact,S.encode(s,"boundary"));
   const old=G.createState(now,"normal");old.intro.complete=true;old.intro.touches=8;old.orbs="12345";old.totalOrbs="12345";old.runOrbsEarned="12345";
   localStorage.setItem(S.KEYS.normal,S.encode(old,"old-fixture"));
  });
  const oldRaw=await page.evaluate(()=>localStorage.getItem("kotowari_v31_normal"));
  await page.goto(base);
  await page.waitForFunction(()=>document.body.classList.contains("compact-campaign")&&document.querySelector("[data-common-value=existence]")?.textContent==="1");
  // The separate 999-shard fixture has no automation engravings.
  const lockedLabels=await page.evaluate(async()=>{const S=await import("./save.mjs");const M=await import("./compact-campaign-ui-v357.mjs");const state=S.decode(localStorage.getItem(S.KEYS.compact),"normal",true);const div=document.createElement("div");div.innerHTML=M.compactAutomationHTML(state,false);return [...div.querySelectorAll("[data-compact-auto],[data-compact-priority]")].map(n=>({disabled:n.disabled,label:n.getAttribute("aria-label")}));});
  assert.equal(lockedLabels.length,7);
  assert.ok(lockedLabels.every(x=>x.disabled&&x.label.startsWith("未解放")));

  assert.match(await page.locator("[data-main-convergence-reward]").textContent(),/かけら1/);
  await page.locator("#convergeMain").click();
  await page.waitForFunction(()=>document.querySelector("[data-common-value=existence]")?.textContent==="2");
  assert.equal(await page.locator("[data-common-value=existence]").textContent(),"2");
  assert.equal(await page.evaluate(()=>localStorage.getItem("kotowari_v31_normal")),oldRaw);
  await page.reload();
  await page.waitForFunction(()=>document.querySelector("[data-common-value=existence]")?.textContent==="2");
  await page.locator('button[data-action="organizer"]').first().click();
  assert.equal(await page.locator('#organizerLinks [data-action="exit-compact"]').count(),0,"old version is not on the top-level menu");
  await page.locator('#organizerLinks [data-organizer="settings"]').click();
  await page.locator('[data-action="exit-compact"]').click();
  await page.locator("#confirmYes").click();
  await page.waitForURL(/legacy=1/);
  await page.waitForFunction(()=>document.querySelector("#saveIndicator")?.textContent!=="準備中");
  assert.ok(await page.locator("#compactOrbHud").isHidden());
  assert.equal(await page.evaluate(()=>document.body.classList.contains("compact-campaign")),false);
  assert.equal(await page.locator("#primaryValue").textContent(),"12,345");
  const compactRaw=await page.evaluate(()=>localStorage.getItem("kotowari_v31_compact_v1"));
  await page.locator('button[data-action="organizer"]').first().click();
  await page.locator('#organizerLinks [data-action="enter-compact"]').click();
  await page.locator("#confirmYes").click();
  await page.waitForURL(/compact=1/);
  await page.waitForFunction(()=>document.querySelector("[data-common-value=existence]")?.textContent==="2");
  const saved=await page.evaluate(async raw=>{const S=await import("./save.mjs");const before=S.decode(raw,"normal",true),after=S.decode(localStorage.getItem(S.KEYS.compact),"normal",true);return {before:before.surplusExistence,after:after.surplusExistence,lifetime:after.totalExistenceEarned};},compactRaw);
  assert.equal(saved.before,saved.after);assert.equal(saved.after,"1e0");assert.equal(saved.lifetime,"1e0");
  await page.goto(base+"?compact=0&dev=1");
  await page.waitForFunction(()=>window.KOTOWARI_DEBUG);
  assert.equal(await page.evaluate(()=>window.KOTOWARI_DEBUG.storeKey),"kotowari_v31_normal");
  assert.ok(await page.locator("#compactOrbHud").isHidden());
  await page.goto(base+"update.html?legacy=1");
  assert.match(await page.locator("#back").getAttribute("href"),/legacy=1/);
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 // Short phones must retain both an interactive playfield and reachable sheet controls.
 const phone = await browser.newContext({
  viewport: {width: 320, height: 568}, isMobile: true, hasTouch: true,
  reducedMotion: "reduce", serviceWorkers: "block"
 });
 const short = await phone.newPage();
 await short.goto(base + "numbers.mjs");
 await short.evaluate(async () => {
  const G = await import("./game.mjs");
  const S = await import("./save.mjs");
  const state = G.createState(Date.now(), "normal", true);
  state.intro.complete = true;
  state.intro.touches = 8;
  G.addOrbs(state,"35000");
  for(let i=0;i<6;i++)assertPurchase(i);
  function assertPurchase(i){if(!G.buyCompact(state,"moment","moment:"+i,"1").ok)throw Error("combo fixture");}
  localStorage.setItem(S.KEYS.compact, S.encode(state, "short phone"));
 });
 await short.goto(base + "?compact=1&dev=1");
 await short.waitForFunction(() => window.KOTOWARI_DEBUG?.state()?.compactEconomy);
 await short.locator('[data-stage="existence"]').tap();
 const layout = await short.evaluate(() => {
  const field = document.querySelector("#touchField");
  const core = field.querySelector(field.classList.contains("orb-live") ? "#orb3d" : ".matrix-hero-cube").getBoundingClientRect();
  const expand = document.querySelector("#expandButton").getBoundingClientRect();
  const nav = document.querySelector("#stageNav").getBoundingClientRect();
  const stages = [...document.querySelectorAll("#stageNav button[data-stage]")];
  const center = {x: core.x + core.width / 2, y: core.y + core.height / 2};
  const point = document.elementFromPoint(center.x, center.y)?.closest("#touchField") === field ? center : null;
  return {
   point, expandSize: [expand.width, expand.height], navBottom: nav.bottom,
   iconMask: getComputedStyle(stages[0], "::before").maskImage,
   auraTransition: getComputedStyle(document.querySelector("#uxGrowthAura")).transitionDuration
  };
 });
 assert.ok(layout.point, "a short-phone playfield remains tappable above the half sheet");
 assert.ok(layout.expandSize.every(size => size >= 44));
 assert.ok(layout.navBottom <= 568);
 assert.match(layout.iconMask, /data:image/);
 assert.equal(layout.auraTransition, "0s");
 const initial = await short.locator("#compactOrbBalance").textContent();
 await short.touchscreen.tap(layout.point.x, layout.point.y);
 await short.waitForFunction(before => document.querySelector("#compactOrbBalance").textContent !== before, initial);
 await short.locator("#compactCombo").waitFor({state:"visible",timeout:2000});
 await checkChrome(short,"short phone");
 assert.ok(await short.evaluate(()=>document.querySelector(".compact-orb-balance").getBoundingClientRect().right<=document.querySelector("#compactCombo").getBoundingClientRect().left));
 await short.locator("#compactDpsToggle").tap();
 for(let i=1;i<10;i++)await short.touchscreen.tap(layout.point.x,layout.point.y);
 await short.waitForFunction(()=>document.querySelector("#uxGainEffects").textContent.includes("反響"),null,{timeout:2500});
 assert.ok(await short.evaluate(()=>{
  const rect=id=>document.getElementById(id).getBoundingClientRect();
  return rect("uxGain").left>=rect("compactIncome").right&&rect("uxGain").right<=innerWidth;
 }),"DPS and echo must fit without overlap");
 await short.locator("#expandButton").tap();
 assert.equal(await short.locator("#sheet").getAttribute("data-state"), "full");
 await short.locator('#sheetHandle [data-action="collapse-sheet"]').tap();
 assert.ok(await short.locator("#sheet").isHidden());
 await short.goto(base+"numbers.mjs");
 await short.evaluate(async()=>{
   const G=await import("./game.mjs"),S=await import("./save.mjs");
   const s=G.createState(Date.now(),"normal",true);
   s.intro.complete=true;s.intro.touches=8;G.addOrbs(s,"999999");
   localStorage.setItem(S.KEYS.compact,S.encode(s,"threshold"));
 });
 await short.goto(base+"?compact=1&dev=1");
 await short.waitForFunction(()=>window.KOTOWARI_DEBUG?.state()?.compactEconomy);
 assert.equal(await short.evaluate(()=>window.KOTOWARI_DEBUG.state().time.unlocked),false);
 await short.touchscreen.tap(layout.point.x,layout.point.y);
 await short.waitForFunction(()=>document.body.dataset.uiStage==="time",null,{timeout:5000});
 assert.equal(await short.evaluate(()=>window.KOTOWARI_DEBUG.state().time.unlocked),true);
 await short.goto(base+"numbers.mjs");
 await short.evaluate(async()=>{
   const G=await import("./game.mjs"),S=await import("./save.mjs");
   const s=G.createState(Date.now(),"normal",true);
   s.intro.complete=true;s.intro.touches=8;G.addOrbs(s,"30000000");
   if(G.buyCompact(s,"source","source:0","MAX").count!==14)throw Error("Lv14 fixture");
   localStorage.setItem(S.KEYS.compact,S.encode(s,"source14"));
 });
 await short.goto(base+"?compact=1&dev=1");
 await short.waitForFunction(()=>window.KOTOWARI_DEBUG?.state()?.compactEconomy);
 await short.evaluate(()=>window.KOTOWARI_DEBUG.open("existence","sources"));
 const nextSource=short.locator('[data-compact-card="source:1"]');
 assert.notEqual(await nextSource.locator('[data-c-name]').textContent(),"？？？");
 assert.ok(await nextSource.locator('button').isDisabled());
 assert.notEqual(await nextSource.locator('[data-c-cost]').textContent(),"？？？");
 await checkChrome(short,"source14");
 await phone.close();
 console.log("PASS compact campaign browser: mobile cards, purchase, automation, stages, persistence and isolation");
}finally{await browser?.close();server?.kill();}
