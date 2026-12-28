// 備份期間與恢復（JHQ-1225-114）。畫面操作另見 scripts/catalog-wait-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';
import {createCatalogRetry,createBackoff,createReturnCheck} from '../catalog-retry.mjs';
import {catalogBackupNotice,productCheckNotice,NOTICE_LANGS} from '../catalog-backup-notice.mjs';
const setup=({needed=()=>true,run=async()=>{},random=()=>.5}={})=>{
 const on={},target={addEventListener:(k,f)=>{on[k]=f}},doc={...target,hidden:false},timers={list:[],setTimeout(f,ms){const x={f,ms};this.list.push(x);return x},clearTimeout(x){this.list=this.list.filter(y=>y!==x)}};
 return {on,doc,timers,retry:createCatalogRetry({needed,run,doc,win:target,timers,random}),fire:async()=>{const x=timers.list.shift();await x.f()}};
};
test('每 60 秒多一點再試一次，延遲是隨機的；恢復後不再排',async()=>{
 let need=true,runs=0;const s=setup({needed:()=>need,run:async()=>{runs++}});s.retry.next();assert.equal(s.timers.list[0].ms,67500);await s.fire();assert.equal(runs,1);assert.equal(s.timers.list.length,1);need=false;await s.fire();assert.equal(s.timers.list.length,0);
 for(const [r,ms] of [[0,60000],[1,75000]]){const t=setup({random:()=>r});t.retry.next();assert.equal(t.timers.list[0].ms,ms)}
});
test('頁面在背景不打；回到前景、恢復連線、返回快取各再試一次，也有隨機延遲',async()=>{
 const s=setup();s.retry.next();s.doc.hidden=true;s.on.visibilitychange();assert.equal(s.timers.list.length,0);s.retry.next();s.on.online();assert.equal(s.timers.list.length,0);
 s.doc.hidden=false;s.on.visibilitychange();assert.deepEqual(s.timers.list.map(x=>x.ms),[2000]);s.on.online();assert.equal(s.timers.list.length,1,'不會疊兩個');s.timers.list=[];s.on.pageshow({persisted:false});assert.equal(s.timers.list.length,0);s.on.pageshow({persisted:true});assert.equal(s.timers.list.length,1);
});
test('上一次還沒回來就不重複打；失敗後照樣排下一次',async()=>{
 let runs=0,done;const s=setup({run:()=>{runs++;return new Promise((_,no)=>{done=no})}});const first=s.retry.now();await s.retry.now();s.on.online();assert.equal(runs,1);assert.equal(s.timers.list.length,0);done(Error('down'));await first;assert.equal(s.timers.list.length,1);
});
test('計時到時已經不需要，就不打',async()=>{let need=true,runs=0;const s=setup({needed:()=>need,run:async()=>{runs++}});s.retry.next();need=false;await s.fire();assert.equal(runs,0)});
test('結帳設定讀好幾次：成功的先到先用、更晚送出的再覆蓋；失敗不蓋掉成功；較舊的「開」晚到不蓋掉較新的「關」',async()=>{
 const {createCheckoutEntry}=await import('../checkout-entry.mjs');
 const page=()=>{const said=[],read=createCheckoutEntry(),jobs=[];return {said,ask(){const job={};jobs.push(job);job.done=read({delay:0,store:null,onEnabled:()=>said.push('開'),onDisabled:()=>said.push('關'),onState:s=>said.push(s),service:{call:()=>new Promise((yes,no)=>{job.yes=yes;job.no=no})}});return job}}};
 const tick=()=>new Promise(r=>setTimeout(r)),on={enabled:true},off={enabled:false};
 let p=page(),a=p.ask(),b=p.ask();await tick();a.yes(on);await a.done;assert.deepEqual(p.said,['開','open'],'第一次先到就先用');b.yes(off);await b.done;assert.deepEqual(p.said.slice(2),['關','paused'],'更晚送出的到了再覆蓋');
 p=page();a=p.ask();b=p.ask();await tick();b.yes(off);await b.done;a.yes(on);await a.done;assert.deepEqual(p.said,['paused'],'較舊的開不蓋掉較新的關');
 p=page();a=p.ask();b=p.ask();await tick();b.yes(on);await b.done;a.no(Error('timeout'));await a.done;assert.deepEqual(p.said,['開','open']);
 p=page();a=p.ask();await tick();a.yes(on);await a.done;b=p.ask();await tick();b.no(Error('down'));await b.done;assert.deepEqual(p.said,['開','open'],'重讀失敗，保留已成功的');
});
test('只是慢和確定讀不到是兩種說法，九種語言都有；商品還在確認時不說下架',()=>{
 const iso='2026-11-28T11:25:20Z',seen=new Set();
 for(const lang of NOTICE_LANGS){const slow=catalogBackupNotice(iso,lang,true);assert.notEqual(slow,catalogBackupNotice(iso,lang));assert.doesNotMatch(slow,/\{date\}|LINE/);seen.add(slow);for(const w of [true,false])seen.add(productCheckNotice(w,lang))}
 assert.equal(seen.size,27);assert.match(catalogBackupNotice(iso,'zh',true),/^連線較慢，先顯示備份（.+）；最新資料到了會自動更新並恢復下單。$/);assert.match(productCheckNotice(true,'zh'),/正在確認.*最新資料/);
 for(const w of [true,false])assert.doesNotMatch(productCheckNotice(w,'zh')+productCheckNotice(w,'en'),/下架|未公開|unavailable/);
});
test('結帳設定重讀失敗：保留最後成功的值，同時記得還要再確認；只有更晚送出的成功才取消',async()=>{
 const {createCheckoutEntry}=await import('../checkout-entry.mjs'),tick=()=>new Promise(r=>setTimeout(r));
 const page=()=>{const said=[],read=createCheckoutEntry(),p={said,behind:null,ask(){const job={};job.done=read({delay:0,store:null,onEnabled:()=>said.push('開'),onDisabled:()=>said.push('關'),onBehind:v=>{p.behind=v},service:{call:()=>new Promise((yes,no)=>{job.yes=yes;job.no=no})}});return job}};return p};
 for(const [first,second,said] of [[true,false,['開','關']],[false,true,['開']]]){const p=page();let a=p.ask();await tick();a.yes({enabled:first});await a.done;assert.equal(p.behind,false);
  const b=p.ask(),c=p.ask();await tick();c.no(Error('503'));await c.done;assert.equal(p.behind,true);b.yes({enabled:first});await b.done;assert.equal(p.behind,true,'較早送出、晚到的成功，不取消「需要再確認」');
  a=p.ask();await tick();a.yes({enabled:second});await a.done;assert.equal(p.behind,false);assert.deepEqual(p.said,said)}
 const p=page(),a=p.ask(),b=p.ask();await tick();b.yes({enabled:false});await b.done;a.no(Error('late'));await a.done;assert.equal(p.behind,false,'較舊的失敗晚到，不算');
 const q=page(),x=q.ask();await tick();x.no(Error('down'));await x.done;assert.equal(q.behind,false,'從沒讀到過，由每 60 秒的重試處理');
});
test('退避重試：次數有限、越等越久、成功就停；恢復連線重新算；頁面在背景不打',async()=>{
 const on={},target={addEventListener:(k,f)=>{on[k]=f}},doc={...target,hidden:false},timers={list:[],setTimeout(f,ms){const x={f,ms};this.list.push(x);return x},clearTimeout(x){this.list=this.list.filter(y=>y!==x)}};
 let need=true,runs=0;const r=createBackoff({needed:()=>need,run:async()=>{runs++;throw Error('503')},doc,win:target,timers,random:()=>0}),waits=[],go=async(n=5)=>{while(n--&&timers.list.length){const x=timers.list.shift();waits.push(x.ms);await x.f()}};
 r.next();r.next();assert.equal(timers.list.length,1,'不會疊兩個');await go();assert.deepEqual(waits,[2000,5000,15000,30000,60000]);assert.equal(runs,5);assert.equal(r.done(),true);r.next();assert.equal(timers.list.length,1,'用完改低頻，只排一個');
 // 低頻：隔 5～10 分鐘；背景停止；低頻重試期間仍算「已試完」，畫面說明不來回閃
 assert.equal(timers.list[0].ms,300000);{const at=timers.list.shift(),p=at.f();assert.equal(r.done(),true);await p;assert.equal(runs,6);assert.equal(r.done(),true);assert.equal(timers.list.length,1)}
 doc.hidden=true;on.visibilitychange();assert.equal(timers.list.length,0,'背景停止');doc.hidden=false;
 {const late=createBackoff({needed:()=>true,run:async()=>{},doc:{hidden:false,addEventListener(){}},win:{addEventListener(){}},timers,random:()=>.99,waits:[]});late.next();const ms=timers.list.pop().ms;assert.ok(ms>300000&&ms<=600000,ms)}
 on.online();assert.equal(r.done(),false);doc.hidden=true;on.visibilitychange();assert.equal(timers.list.length,0);r.next();assert.equal(timers.list.length,0);doc.hidden=false;on.visibilitychange();assert.equal(timers.list.length,1);
 need=false;await go();assert.equal(runs,6,'已經不需要就不打');
});
test('回到頁面的重讀：三個事件合成一次；不需要、還在背景、不是返回快取時不讀；平常不排時間',()=>{
 const on={},add=(k,f)=>{on[k]=f},doc={addEventListener:add,hidden:false},list=[],timers={setTimeout:f=>list.push(f)};let need=true,runs=0;
 createReturnCheck({needed:()=>need,run:()=>{runs++},doc,win:{addEventListener:add},timers});assert.equal(list.length,0,'平常不排');
 on.visibilitychange();on.online();on.pageshow({persisted:true});assert.equal(list.length,1);list.shift()();assert.equal(runs,1);
 need=false;on.online();list.shift()();assert.equal(runs,1);need=true;on.pageshow({persisted:false});assert.equal(list.length,0);doc.hidden=true;on.visibilitychange();on.online();assert.equal(list.length,0,'背景不排');
 doc.hidden=false;on.visibilitychange();doc.hidden=true;list.shift()();assert.equal(runs,1,'又切走就不讀');doc.hidden=false;on.visibilitychange();list.shift()();assert.equal(runs,2);
});
