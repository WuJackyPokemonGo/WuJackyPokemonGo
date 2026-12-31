import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {taipeiShort,taipeiMonthDay,overseasStatus,p8591Status,p8591LineMessage} from '../checkout-service.mjs';import {foreignDeadline} from '../checkout-deadline-text.mjs';import {tr} from '../storefront-locale.mjs';import {ENGLISH_PAGE} from '../guide.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),L=['ja','ko','vi','th','id','es','pt'],AT='2027-01-02T06:30:00Z';
test('外語日期寫月份名並註明台灣時間，中文不變',()=>{
 assert.equal(taipeiShort(AT),'01/02 14:30');assert.equal(taipeiMonthDay(AT),'Jan 2, 14:30');assert.equal(taipeiMonthDay('2026-12-31T16:05:00Z'),'Jan 1, 00:05','跨日照台灣時間');assert.equal(taipeiMonthDay(AT,'ja'),'1月2日 14:30');
 for(const l of L)assert.doesNotMatch(taipeiMonthDay(AT,l),/01\/02/);
 for(const [zh,en] of [overseasStatus({payment_method:'paypal',status:'pending_review',hold_until:AT,overseas:{contacted_at:AT}}),p8591Status({payment_method:'p8591',status:'pending_review',p8591:{store_until:AT}})]){assert.match(zh,/01\/02 14:30/);assert.match(en,/held until Jan 2, 14:30, Taiwan time\)/)}
 const [zh,en]=p8591LineMessage('WJ-1',AT,{payable:10,subtotal:8,fee:2});assert.match(zh,/01\/02 14:30/);assert.match(en,/before Jan 2, 14:30 \(Taiwan time\)/);
});
test('首頁轉帳寫明台灣的銀行、台幣',()=>{for(const l of L){const t=tr('轉帳／匯款','Bank transfer (TWD)',l);assert.match(t,/TWD/,l);assert.match(t,/台湾|대만|Đài Loan|ไต้หวัน|Taiwan|Taiwán/,l)}});
test('付款期限：每種語言都說要付全額，讀不到期限時也一樣',()=>{
 const full={en:/in full/,ja:/全額/,ko:/전액/,vi:/trả đủ/,th:/ให้ครบ/,id:/lunasi/,es:/importe total/,pt:/valor total/};
 for(const l of ['en',...L])for(const c of [{hold_minutes:60,report_grace_minutes:60},null])assert.match(foreignDeadline(c,l),full[l],l);
 assert.match(foreignDeadline({hold_minutes:60,report_grace_minutes:60},'ja'),/ご注文から1 ?時間以内に全額をお支払いのうえ、2 ?時間以内に支払いを報告してください。/);
});
test('購買須知：七種語言先說明這頁以英文顯示，中英不顯示',()=>{
 assert.deepEqual(Object.keys(ENGLISH_PAGE),L);assert.equal(new Set(Object.values(ENGLISH_PAGE)).size,7);const h=read('guide.html');assert.ok(h.indexOf('id="langNote"')<h.indexOf('<h1'));assert.match(h,/id="langNote"[^>]* hidden/);
});
