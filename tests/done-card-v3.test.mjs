import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {doneMessage,payInfoMode,orderForPhase,payPhase,REPORTED_WAIT_TEXT} from '../checkout-service.mjs';
// Dot V3 複驗：剛下單的完成卡和頁首通知，在別頁回報後按更新、或跨過第 60／61 分鐘時，仍寫「請依下方資訊付款」。
const T0=Date.parse('2026-12-19T00:00:00Z'),min=m=>T0+m*60000;
const base=m=>({id:'o',code:'WJ-1',status:'pending_review',total:500,received:0,created_at:new Date(T0).toISOString(),hold_until:new Date(min(60)).toISOString(),report_until:new Date(min(120)).toISOString(),payment_method:m,payment_reported:false,expired:false,auto_cancelled:false});
const PAYWORDS=/依下方資訊在期限內付款|pay with the details below/i;
test('完成卡只在還能付款時出現付款指示（銀行、無卡、LINE Pay × 中英）',()=>{
 for(const m of ['bank','cardless','cardless2','linepay']){
  for(const at of [10,59]){const o=orderForPhase(base(m),payPhase(base(m),min(at)));const d=doneMessage('placed',o,payInfoMode(o));assert.match(d[1],PAYWORDS);assert.match(d[3],PAYWORDS)}
  // 別頁已回報 → 按更新
  for(const at of [10,59,60,61,75,119]){const raw={...base(m),payment_reported:true,reported_at:new Date(min(at)).toISOString()};const o=orderForPhase(raw,payPhase(raw,min(at)));const d=doneMessage('placed',o,payInfoMode(o));
   assert.equal(payInfoMode(o),'reported',m+' '+at);assert.doesNotMatch(d.join(' '),PAYWORDS);assert.equal(d[1],REPORTED_WAIT_TEXT[0]);assert.equal(d[3],REPORTED_WAIT_TEXT[1])}
  // 未回報，頁面開著跨過第 60／61 分鐘、第 120／125 分鐘
  for(const at of [60,61,75,119,120,125]){const o=orderForPhase(base(m),payPhase(base(m),min(at)));const mode=payInfoMode(o);const d=doneMessage('placed',o,mode);
   assert.notEqual(mode,'pay',m+' '+at);assert.doesNotMatch(d.join(' '),PAYWORDS,m+' '+at);assert.match(d[1],/請勿再付款|請看下方最新狀態/)}
  // 已核款、已取消
  for(const o of [{...base(m),received:500,status:'arrived_for_check'},{...base(m),status:'cancelled'}]){const d=doneMessage('placed',o,payInfoMode(o));assert.doesNotMatch(d.join(' '),PAYWORDS)}
 }
});
test('8591、海外：下單後說明照舊；已完成就改中性；剛回報的卡不變；沒有完成卡時不顯示',()=>{
 const p={...base('p8591'),hold_until:null,report_until:null};assert.match(doneMessage('placed',p,payInfoMode(p))[1],/8591/);
 const ov={...base('usd_paypal'),hold_until:null,report_until:null};
 assert.equal(doneMessage('placed',{...p,status:'completed'},'stop')[0],'訂單狀態已更新');
 assert.match(doneMessage('reported',base('bank'),'reported')[1],/核對收款後/);
 assert.equal(doneMessage('',base('bank'),'pay'),null);
 assert.ok(ov);
});
test('結帳頁：完成卡讀目前畫面狀態；下單時頁首付款提示在離開可付款後改成中性',()=>{
 const js=fs.readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(js,/function renderDone\(\)\{const box=\$\('orderDone'\);if\(!box\)return;const o=current&&shown\(current\),mode=payInfoMode\(o\),msg=doneMessage\(justDone,o,mode\)/);
 assert.match(js,/function tell\(zh,en=zh\)\{placedPrompt=false;/);
 assert.match(js,/tell\('下單成功。請保存查詢碼，再依下方資訊付款並回報。','Order placed\. Save your lookup code, then pay and report below\.'\);placedPrompt=true\}/);
 assert.match(js,/renderDone\(\);renderPayInfo\(o\);settlePlacedPrompt\(o\);/);
 assert.match(js,/function settlePlacedPrompt\(o\)\{if\(placedPrompt&&payInfoMode\(o\)!=='pay'/);
});
