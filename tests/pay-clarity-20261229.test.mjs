// 付款說明：無卡存款怎麼操作、金額提醒、帳號顯示、怎麼回到訂單、已結束的訂單。實際畫面見 scripts/pay-clarity-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';
import {cardlessGuide,cardlessAmountWarning,cardlessChoice,bankEnglish,REPORT_NEEDS} from '../checkout-service.mjs';import {page,settle} from './checkout-page-harness.mjs';
test('無卡存款：中國信託寫官網查得到的按鈕；其他銀行沒查到就不寫按鈕文字',()=>{
 assert.match(cardlessGuide('中國信託').how[0],/「無卡交易」→「中信帳號 無卡存款」/);
 for(const b of ['國泰世華','測試銀行','']){const g=cardlessGuide(b);assert.doesNotMatch(g.how.join(),/「/,b);assert.doesNotMatch(JSON.stringify(g),/中信|undefined/)}
 for(const b of ['中國信託','國泰世華'])assert.ok(cardlessGuide(b).only[0].includes(b));assert.equal(cardlessGuide('中國信託').help.length,4)});
test('金額提醒：有零頭、超過銀行每日 3 萬元才提醒；沒查證上限的銀行不寫上限',()=>{
 for(const n of [0,100,1200,30000])assert.equal(cardlessAmountWarning(n,'中國信託'),null,String(n));
 for(const n of [120,1250,29999])assert.match(cardlessAmountWarning(n,'國泰世華')[0],/只收鈔票/);
 assert.match(cardlessAmountWarning(30100,'國泰世華銀行')[0],/每天 3 萬元/);assert.equal(cardlessAmountWarning(30100,'測試銀行'),null);
 assert.match(cardlessAmountWarning(120,'中國信託')[0],/改用其他付款方式/);assert.match(cardlessAmountWarning(120,'中國信託',true)[0],/先不要存款，聯絡官方 LINE/)});
test('選付款方式時的期限跟著設定；讀不到就不寫數字',()=>{assert.match(cardlessChoice('中國信託',['1 小時','1 hour'])[0],/下單後 1 小時內要付清/);assert.doesNotMatch(cardlessChoice('',null).join(),/\d|undefined|null/)});
test('英文介面的銀行名稱帶中文招牌名；沒有對照的照原樣',()=>{assert.equal(bankEnglish('中國信託'),'CTBC (中國信託)');assert.equal(bankEnglish('測試銀行'),'測試銀行');assert.equal(bankEnglish(),'')});
test('回報時間的說明依付款方式',()=>{assert.match(REPORT_NEEDS.bank.time[0],/轉帳明細/);assert.match(REPORT_NEEDS.cardless.time[0],/ATM 交易明細表/);assert.equal(REPORT_NEEDS.cardless2.time,REPORT_NEEDS.cardless.time);assert.match(REPORT_NEEDS.linepay.time[0],/LINE Pay/)});
test('訂單頁：寫怎麼回來；已回報、已取消的不顯示取消按鈕；自動取消的說明下一步',async()=>{
 const text=p=>p.$('payInfo').textContent,opt={order:{hold_until:'2026-12-22T04:30:00Z',report_until:'2026-12-22T05:30:00Z'}};
 const m=await page({member:true,...opt});await settle();assert.match(text(m),/我的訂單/);assert.doesNotMatch(text(m),/查詢碼/);
 const gone=await page({member:true,order:{status:'cancelled',auto_cancelled:true}});await settle();assert.match(text(gone),/已自動取消，請不要再付款.*重新下單/s);assert.equal(gone.$('cancelOrder').hidden,true);
 const done=await page({member:true,order:{payment_reported:true}});await settle();assert.equal(done.$('cancelOrder').hidden,true)});
