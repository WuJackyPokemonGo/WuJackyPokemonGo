// 付款期限、回報寬限、件數與未付款筆數：前台顯示的數字只來自結帳設定；讀不到就不寫數字，也不放寬付款判斷。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orderRules,duration,ruleText,applyRules,routeLines} from '../order-rules.mjs';
import {payInfoMode,PAY_ROUTES} from '../checkout-service.mjs';
import {buyNowCheck,buyNowStopText} from '../buy-now.mjs';
import {maxUnitsFrom} from '../order-limits.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const KEYS=['pay','report','cancel','summary','limits','route'],BASE={hold_minutes:60,report_grace_minutes:60,max_units:20,max_unpaid_per_buyer:1};
const number=/\d+ ?(小時|分鐘|件|筆|hour|minute|item|unpaid)/;
test('正常設定：60＋60 分、20 件、1 筆',()=>{
 assert.deepEqual(orderRules(BASE),{hold:60,report:120,maxUnits:20,maxUnpaid:1});
 assert.match(ruleText('pay',BASE)[0],/下單後 1 小時內付清/);assert.match(ruleText('pay',BASE)[1],/within 1 hour of/);
 assert.match(ruleText('report',BASE)[0],/下單後 2 小時內在網站回報付款。付款期限過後只能回報已完成的付款，不能再付款/);
 assert.match(ruleText('limits',BASE)[0],/每筆訂單最多 20 件，每位買家同時最多 1 筆未付款訂單/);assert.match(ruleText('limits',BASE)[1],/up to 20 items per order, and up to 1 unpaid order per buyer/);
});
test('改過的設定：文字跟著變，不留舊數字',()=>{
 const c={hold_minutes:90,report_grace_minutes:30,max_units:5,max_unpaid_per_buyer:3};
 assert.deepEqual(duration(90),['90 分鐘','90 minutes']);assert.deepEqual(duration(180),['3 小時','3 hours']);
 assert.match(ruleText('summary',c)[0],/下單後 90 分鐘內付清.*下單後 2 小時內回報付款/);
 assert.match(ruleText('limits',c)[0],/最多 5 件，每位買家同時最多 3 筆/);
 assert.match(routeLines('taiwan',c)[1][0],/下單後 90 分鐘內付清/);
 assert.match(ruleText('report',{...BASE,report_grace_minutes:0})[0],/下單後 1 小時內也要在網站回報付款，期限過後請勿再付款/,'沒有寬限時不說還有第二段');
 for(const k of ['p8591','overseas'])assert.deepEqual(routeLines(k,c),PAY_ROUTES[k].lines,'8591／海外不受影響');
});
test('設定讀不到或不合法：沒有任何猜測的數字；只缺一項時只有那一項不寫',()=>{
 for(const bad of [null,undefined,{},{hold_minutes:null,report_grace_minutes:null},{hold_minutes:'abc',report_grace_minutes:60,max_units:0,max_unpaid_per_buyer:99},{hold_minutes:5,report_grace_minutes:60},{hold_minutes:true,max_units:true,max_unpaid_per_buyer:''}])
  for(const k of KEYS)for(const t of ruleText(k,bad))assert.doesNotMatch(t,number,`${k} ${JSON.stringify(bad)}`);
 assert.equal(orderRules({hold_minutes:60}).report,null,'沒有寬限設定就不推算回報期限');
 const t=ruleText('limits',{...BASE,max_unpaid_per_buyer:undefined})[0];assert.match(t,/最多 20 件/);assert.match(t,/未付款訂單數也有上限/);
 const fromTerms=ruleText('limits',{...BASE,max_unpaid_per_buyer:undefined,terms_zh:'7. 訂單數量與自助下單限制｜目前每筆訂單最多 20 件；每位買家同時最多保有 1 筆未付款訂單（不分付款方式）。',terms_en:'7. Order size and self-checkout limits | Each buyer may have only 1 unpaid order at a time (any payment method).'})[0];
 assert.match(fromTerms,/每位買家同時最多 1 筆未付款訂單/);
});
test('設定讀不到時仍擋過量，訊息不寫數字；付款資訊只看訂單自己的期限',()=>{
 const p={id:'a',price:1,status:'available',stock_quantity:99};
 assert.equal(maxUnitsFrom(null),20,'內部防線沒有放寬');
 const stop=buyNowCheck(p,21,true,20,false);assert.deepEqual(stop,{ok:false,reason:'limit',max:null});for(const t of buyNowStopText(stop).slice(0,2))assert.doesNotMatch(t,/\d|\{n\}/);
 assert.equal(buyNowCheck(p,21,true,20).max,20);
 assert.match(read('storefront.mjs'),/over&&!limitKnown\?t\('商品件數超過單筆訂單上限/);assert.match(read('checkout.mjs'),/orderRules\(config\)\.maxUnits===null\?tr\('商品件數超過單筆訂單上限/);
 const order={payment_method:'bank',status:'pending_review',received:0,payment:{bank_account:'0'}};
 assert.equal(payInfoMode({...order,hold_until:null}),'unknown','期限無效時不顯示收款資訊');
 assert.doesNotMatch(read('checkout-service.mjs').slice(read('checkout-service.mjs').indexOf('export function payPhase')),/orderRules|ruleText\(/,'付款判斷不使用說明文字的設定');
});
test('HTML 先放不含數字的版本，和程式產生的完全相同；三頁都會套用設定',()=>{
 for(const [f,keys] of [['guide.html',['pay','report','cancel']],['checkout.html',['summary','limits']],['checkout-review.html',['summary','limits']]]){const html=read(f);
  for(const k of keys){const [z,e]=ruleText(k,null);assert.ok(html.includes(`<li data-rule="${k}" data-zh="${z}" data-en="${e}">${z}</li>`),f+' '+k)}
  assert.doesNotMatch(html,/下單後 [12] 小時|within [12] hours? of ordering/,f)}
 const nodes=KEYS.slice(0,2).map(rule=>({dataset:{rule},textContent:''}));applyRules({querySelectorAll:()=>nodes},BASE,false);assert.match(nodes[0].textContent,/within 1 hour/);
 for(const f of ['guide.mjs','checkout.mjs'])assert.match(read(f),/applyRules\(document,config,locale==='zh'\)/,f);
});
test('對外文字不寫核對時限；已回報的訂單保留到確認收款或取消',()=>{
 for(const c of [BASE,null])for(const k of ['cancel','summary']){assert.match(ruleText(k,c)[0],/已回報的訂單會保留到本店確認收款或取消訂單/);assert.match(ruleText(k,c)[1],/stay held until we confirm payment or cancel the order/)}
 for(const f of ['guide.html','checkout.html','checkout-service.mjs','order-rules.mjs','account.mjs','checkout.mjs'])assert.doesNotMatch(read(f),/(12|24) ?小時內(核對|完成核對)|(verif|check)[a-z]* [^.]{0,40}within (12|24) hours/i,f);
});
test('未付款上限：中英文都寫明已回報、等核對的訂單也算；被擋下時的說明和後台欄位一致',()=>{
 for(const c of [BASE,{...BASE,max_unpaid_per_buyer:3},null]){const [z,e]=ruleText('limits',c);assert.match(z,/已回報付款、等本店核對的訂單也算在內/);assert.match(e,/reported payment that we have not confirmed yet also count/)}
 for(const f of ['checkout.html','checkout-review.html']){const h=read(f);assert.match(h,/data-rule="limits" data-zh="[^"]*已回報付款、等本店核對的訂單也算在內[^"]*" data-en="[^"]*reported payment that we have not confirmed yet also count/,f)}
 const svc=read('checkout-service.mjs').match(/rate_limited:\[.*\]/)[0];assert.match(svc,/已回報的請等本店核對/);assert.match(svc,/if you have reported it, please wait for us to confirm/);
 // 同一個網路的其他客人也可能被擋：不能只說「你有未付款訂單」
 assert.match(svc,/如果都不是，可能是和其他客人用了同一個網路[^']*官方 LINE/);assert.match(svc,/you may be sharing a network with another customer[^"]*official LINE/);assert.doesNotMatch(svc,/你目前有未付款|You have an order/);
 assert.match(read('checkout-admin-ui.mjs'),/每位客人同時未付款訂單上限（1–20，已回報待核對的也算）/);
 // 說明要和資料庫的算法一致：回報過的一律計入
 assert.match(read('supabase/review/self-checkout.sql'),/select count\(\*\) into pending_count[\s\S]{0,320}s\.value \? 'payment_report' or/);
});
