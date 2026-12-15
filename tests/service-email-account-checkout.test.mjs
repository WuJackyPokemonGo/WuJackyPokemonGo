import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const LINK='<a class="email-link" href="mailto:service@wujacky.com">service@WuJacky.com</a>';
test('會員頁：忘記密碼、修改 Email 都附客服信箱，LINE 仍排第一（12/14）',()=>{
 const html=read('account.html');
 assert.match(html,/忘記密碼請聯絡官方 LINE @WuJacky，或寫信至 <\/span><a class="email-link" href="mailto:service@wujacky\.com">service@WuJacky\.com<\/a>/);
 assert.match(html,/需要更改請聯絡官方 LINE @WuJacky，或寫信至 <\/span><a class="email-link"/);
});
test('結帳頁與預覽頁：聯絡資料填錯、查詢碼遺失、頁尾一般客服都有信箱；付款區不加信箱',()=>{
 for(const f of ['checkout.html','checkout-review.html']){
  const html=read(f);
  assert.match(html,/聯絡資料填錯請馬上聯絡官方 LINE，或寫信至 <\/span><a class="email-link"/,f);
  assert.match(html,/遺失請聯絡官方 LINE，或寫信至 <\/span><a class="email-link"/,f);
  assert.match(html,/<span class="footer-contact"><span data-zh="一般客服與售後："/,f);
  const result=html.slice(html.indexOf('<section id="result"'),html.indexOf('<section class="card lookup"'));
  assert.doesNotMatch(result,/mailto:/,f+' 付款／訂單區不放信箱，避免變成催單入口');
 }
});
test('不公開私人 Gmail；mailto 一律小寫、顯示文字大寫網域',()=>{
 for(const f of ['account.html','checkout.html','checkout-review.html']){
  const html=read(f);
  assert.doesNotMatch(html,/gmail\.com/i,f);
  assert.doesNotMatch(html,/mailto:[^"]*[A-Z]/,f);
  assert.ok(html.split(LINK).length>=3,f);
 }
});
