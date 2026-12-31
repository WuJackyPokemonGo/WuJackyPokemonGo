// 無卡存款有零頭：存到整百、差額發折扣。文字、回報檢查和後台對帳。資料庫規則見 cardless-round-up-db；實際畫面見 scripts/cardless-round-up-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';
import {cardlessRoundUp,cardlessAmountWarning} from '../checkout-service.mjs';import {checkReport} from '../form-errors.mjs';import {reconcile,nextStep} from '../order-focus.mjs';import {page,settle} from './checkout-page-harness.mjs';
test('往上到整百：50／150／999／30050；整百、其他付款方式、怪數字都沒有',()=>{
 for(const [n,deposit] of [[50,100],[150,200],[999,1000],[30050,30100],[1,100],[29950,30000]])for(const m of ['cardless','cardless2'])assert.deepEqual(cardlessRoundUp(n,m),{deposit,credit:deposit-n});
 for(const [n,m] of [[100,'cardless'],[30000,'cardless2'],[0,'cardless'],[-50,'cardless'],[1.5,'cardless'],[undefined,'cardless'],[150,'bank'],[150,'linepay'],[150,'p8591']])assert.equal(cardlessRoundUp(n,m),null,n+m)});
test('說明寫出存多少、多多少、拿到多少折扣；不退款；中英文都有',()=>{for(const placed of [false,true]){
 for(const [n,deposit,credit] of [[50,'100','50'],[150,'200','50'],[999,'1,000','1']]){const [z,e]=cardlessAmountWarning(n,'中國信託',placed);for(const t of [z,e]){assert.ok(t.includes('NT$ '+deposit),t);assert.ok(t.includes('NT$ '+credit),t)}assert.match(z,/不退款/);assert.match(z,/確認收款後/);assert.match(z,/沒有使用期限/);assert.match(z,/用一次/);assert.match(e,/not refunded/);assert.match(e,/no expiry/);assert.doesNotMatch(z,/立即|馬上|自動發/);assert.doesNotMatch(z,/先不要存款/)}
 assert.match(cardlessAmountWarning(30050,'測試銀行',placed)[0],/30,100/)}
 assert.match(cardlessAmountWarning(150,'中國信託')[0],/不想多存，請改用其他付款方式/)});
test('有零頭又超過銀行上限：只講上限',()=>{for(const b of ['中國信託','國泰世華'])for(const placed of [false,true]){const z=cardlessAmountWarning(30050,b,placed)[0];assert.match(z,/每天 3 萬元/);assert.doesNotMatch(z,/折扣|30,100/)}});
test('訪客沒有會員帳號可以收折扣：不叫他多存',()=>{assert.match(cardlessAmountWarning(150,'中國信託',false,false)[0],/登入會員.*改用其他付款方式/);assert.match(cardlessAmountWarning(150,'中國信託',true,false)[0],/先不要存款，聯絡官方 LINE/)});
test('回報金額填整百不提醒；填別的才提醒',()=>{const v={amount:'200',paid_date:'2026-12-31',paid_hour:'10',paid_minute:'00'},o={method:'cardless',proofs:1,now:Date.parse('2026-12-31T04:00:00Z')};
 assert.equal(checkReport(v,{...o,total:200}).mismatch,false);assert.equal(checkReport({...v,amount:'150'},{...o,total:200}).mismatch,true)});
test('訂單頁：會員看到存入 200、複製也是 200；付款期限照舊；收過部分款項就請客人聯絡',async()=>{
 const text=p=>p.$('payInfo').textContent,opt={order:{payment_method:'cardless',total:150,hold_until:'2026-12-22T04:30:00Z',report_until:'2026-12-22T05:30:00Z'}};
 const m=await page({member:true,...opt});await settle();assert.match(text(m),/存入金額：NT\$ 200/);assert.doesNotMatch(text(m),/應付金額：NT\$ 150/);assert.match(text(m),/訂單金額 NT\$ 150/);
 const g=await page({...opt});await settle();assert.match(text(g),/應付金額：NT\$ 150/);assert.match(text(g),/先不要存款/)});
test('後台對帳：伺服器說可以存整百時，回報整百算相符；沒有就照舊',()=>{const s={total:150,status:'pending_review',payment_method:'cardless',payment_reported:true},up={...s,round_up:{deposit:200,credit:50}};
 assert.equal(reconcile(up,{amount:200}).diff,0);assert.match(reconcile(up,{amount:200}).text,/多存 NT\$ 50/);assert.equal(reconcile(up,{amount:150}).text,'金額相符');assert.equal(reconcile(up,{amount:300}).diff,150);assert.equal(reconcile(s,{amount:200}).diff,50);assert.equal(nextStep(up,{report:{amount:200}}),'客人說付了，請對帳。')});
