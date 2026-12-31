// 無卡存款有零頭：會員同意後存到整百、差額轉折扣。文字、金額和後台對帳。資料庫規則見 cardless-round-up-db；實際畫面見 scripts/cardless-round-up-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {cardlessRoundUp,cardlessAmountWarning,ROUND_UP_TEXT as T} from '../checkout-service.mjs';import {reconcile,nextStep} from '../order-focus.mjs';import {page,settle} from './checkout-page-harness.mjs';
test('往上到整百：50／150／585／999；整百、其他付款方式、怪數字、超過銀行上限都沒有',()=>{
 for(const [n,deposit] of [[50,100],[150,200],[585,600],[999,1000],[1,100],[29950,30000]])for(const m of ['cardless','cardless2'])assert.deepEqual(cardlessRoundUp(n,m,'中國信託'),{deposit,credit:deposit-n});
 assert.deepEqual(cardlessRoundUp(30050,'cardless','測試銀行'),{deposit:30100,credit:50});for(const b of ['中國信託','國泰世華'])assert.equal(cardlessRoundUp(30050,'cardless',b),null);
 for(const [n,m] of [[100,'cardless'],[30000,'cardless2'],[0,'cardless'],[-50,'cardless'],[1.5,'cardless'],[undefined,'cardless'],[150,'bank'],[150,'linepay'],[150,'p8591']])assert.equal(cardlessRoundUp(n,m),null,n+m)});
test('定稿文字：金額帶入訂單實際數字；中英文都有',()=>{const u=cardlessRoundUp(585,'cardless');
 assert.deepEqual(T.note(585,u),['應付 NT$585，請在 ATM 存入 NT$600。確認收款後，多存的 NT$15 會轉為等額會員折扣，不退現金。','Your total is NT$585. Please deposit NT$600 at the ATM. Once we confirm payment, we’ll add an NT$15 discount to your member account. The difference won’t be refunded in cash.']);
 assert.deepEqual(T.agree(u),['我同意將多存的 NT$15 轉為會員折扣，差額不退現金。','I agree to receive the NT$15 difference as a member discount with no cash refund.']);assert.match(T.note(999,cardlessRoundUp(999,'cardless'))[0],/應付 NT\$999，請在 ATM 存入 NT\$1,000。.*多存的 NT\$1 會/);
 for(const v of Object.values(T))for(const t of typeof v==='function'?v.length===2?v(585,u):v(u):v)assert.doesNotMatch(t,/undefined|折扣碼|discount code/)});
test('資料庫還沒支援、訪客、超過上限：維持原本的提醒',()=>{assert.match(cardlessAmountWarning(150,'中國信託')[0],/改用其他付款方式/);assert.match(cardlessAmountWarning(30050,'中國信託')[0],/每天 3 萬元/);assert.doesNotMatch(cardlessAmountWarning(30050,'中國信託')[0],/折扣/);
 assert.match(readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8'),/const roundUpNow=\(\)=>config\?\.cardless_round_up===true&&profile&&/)});
test('訂單頁：下單時同意過的顯示存入 200；沒同意過的（舊訂單）照原本請客人先聯絡；發過折扣後不再叫人存',async()=>{
 const text=p=>p.$('payInfo').textContent,base={payment_method:'cardless',total:150,hold_until:'2026-12-22T04:30:00Z',report_until:'2026-12-22T05:30:00Z'};
 const a=await page({member:true,order:{...base,round_up:{deposit:200,credit:50,given:false}}});await settle();assert.match(text(a),/存入金額：NT\$ 200/);assert.match(text(a),/應付 NT\$150，請在 ATM 存入 NT\$200。.*多存的 NT\$50 會/);assert.doesNotMatch(text(a),/應付金額：NT\$ 150|先不要存款/);
 for(const round_up of [undefined,null]){const p=await page({member:true,order:{...base,round_up}});await settle();assert.match(text(p),/應付金額：NT\$ 150/);assert.match(text(p),/先不要存款/)}});
test('後台對帳：同意存 200 的訂單，回報 200 算相符；回報其他金額要先對帳；沒同意過照舊',()=>{const s={total:150,status:'pending_review',payment_method:'cardless',payment_reported:true},up={...s,round_up:{deposit:200,credit:50,auto:true}};
 assert.equal(reconcile(up,{amount:200}).diff,0);assert.match(reconcile(up,{amount:200}).text,/多存 NT\$ 50/);assert.equal(nextStep(up,{report:{amount:200}}),'客人說付了，請對帳。');
 for(const amount of [150,300])assert.match(nextStep(up,{report:{amount}}),/金額不同/);assert.equal(reconcile(up,{amount:150}).diff,-50);assert.equal(reconcile(s,{amount:200}).diff,50)});
