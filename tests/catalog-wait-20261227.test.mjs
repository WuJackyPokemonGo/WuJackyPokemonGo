// 備份期間與恢復（JHQ-1225-114）。畫面操作另見 scripts/catalog-wait-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';
import {createCatalogRetry} from '../catalog-retry.mjs';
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
test('結帳設定重讀：較早送出、較晚才失敗的那次不能蓋掉恢復後的結果',async()=>{
 const {initCheckoutEntry}=await import('../checkout-entry.mjs');let fail;const said=[],on=tag=>({delay:0,store:null,onEnabled:()=>said.push(tag+' 開'),onDisabled:()=>said.push(tag+' 關'),onState:s=>said.push(tag+' '+s)});
 const old=initCheckoutEntry({...on('舊'),service:{call:()=>new Promise((_,no)=>{fail=no})}});await new Promise(r=>setTimeout(r));await initCheckoutEntry({...on('新'),service:{call:async()=>({enabled:true})}});fail(Error('timeout'));await old;assert.deepEqual(said,['新 開','新 open']);
});
test('只是慢和確定讀不到是兩種說法，九種語言都有；商品還在確認時不說下架',()=>{
 const iso='2026-11-28T11:25:20Z',seen=new Set();
 for(const lang of NOTICE_LANGS){const slow=catalogBackupNotice(iso,lang,true);assert.notEqual(slow,catalogBackupNotice(iso,lang));assert.doesNotMatch(slow,/\{date\}|LINE/);seen.add(slow);for(const w of [true,false])seen.add(productCheckNotice(w,lang))}
 assert.equal(seen.size,27);assert.match(catalogBackupNotice(iso,'zh',true),/^連線較慢，先顯示備份（.+）；最新資料到了會自動更新並恢復下單。$/);assert.match(productCheckNotice(true,'zh'),/正在確認.*最新資料/);
 for(const w of [true,false])assert.doesNotMatch(productCheckNotice(w,'zh')+productCheckNotice(w,'en'),/下架|未公開|unavailable/);
});
