// 2026-12-24：客人在「03 訂單與付款資訊」首屏看不到回報表單，進度「待回報付款」又不能點。
// 可回報時要出現「前往回報付款」，點進度目前步驟也要能捲到表單；已回報／8591 不出現。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {page} from './checkout-page-harness.mjs';

const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('結帳頁首屏有回報入口，且中英文頁一致',()=>{
 for(const f of ['checkout.html','checkout-review.html']){
  const html=src(f);
  assert.match(html,/<button id="reportJump" class="report-jump" type="button" hidden data-zh="前往回報付款" data-en="Report payment">/);
  assert.ok(html.indexOf('id="reportJump"')<html.indexOf('id="lineLink"'),f);
 }
 const js=src('checkout.mjs');
 assert.match(js,/function jumpToReport\(/);
 assert.match(js,/function canReportPayment\(/);
 assert.match(js,/li\.classList\.add\('step-jump'\)/);
});

test('未付款轉帳單：顯示回報入口，目前步驟可前往表單',async()=>{
 const p=await page();
 assert.equal(p.form,true);
 assert.equal(p.$('reportJump').hidden,false);
 const current=p.$('orderSteps').children.find(li=>li.attrs['aria-current']==='step');
 assert.ok(current);
 assert.equal(current.classList.contains('step-jump'),true);
 assert.equal(current.attrs.role,'button');
 assert.match(current.attrs['aria-label'],/前往回報付款/);
 let jumped=false;
 p.$('paymentForm').scrollIntoView=()=>{jumped=true};
 current.onclick();
 assert.equal(jumped,true);
 jumped=false;
 p.$('reportJump').onclick();
 assert.equal(jumped,true);
});

test('已回報、8591、海外單不顯示回報入口',async()=>{
 const reported=await page({order:{payment_reported:true}});
 assert.equal(reported.form,false);
 assert.equal(reported.$('reportJump').hidden,true);
 const p8591=await page({order:{payment_method:'p8591',p8591:{}}});
 assert.equal(p8591.$('paymentForm').hidden,true);
 assert.equal(p8591.$('reportJump').hidden,true);
 const overseas=await page({order:{payment_method:'wise',overseas:{}}});
 assert.equal(overseas.$('paymentForm').hidden,true);
 assert.equal(overseas.$('reportJump').hidden,true);
});

test('英文：回報入口與目前步驟使用英文說明',async()=>{
 const p=await page({lang:'en'});
 assert.equal(p.$('reportJump').hidden,false);
 const current=p.$('orderSteps').children.find(li=>li.attrs['aria-current']==='step');
 assert.equal(current.attrs['aria-label'],'Go to payment report');
});
