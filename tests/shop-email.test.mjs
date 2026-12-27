import test from 'node:test';
import assert from 'node:assert/strict';
import {LINE_CONTACT_URL} from '../contact.mjs';
import {readFileSync} from 'node:fs';
import {SHOP_EMAIL_HREF,SHOP_EMAIL_TEXT,clauseNeedsShopEmail} from '../shop-email.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const link=`<a class="email-link" href="${SHOP_EMAIL_HREF}">${SHOP_EMAIL_TEXT}</a>`;
const header=`<a class="header-email email-link" href="${SHOP_EMAIL_HREF}">${SHOP_EMAIL_TEXT}</a>`;

test('shop contact email uses the capitalised label and a lowercase mailto',()=>{
 assert.equal(SHOP_EMAIL_TEXT,'service@WuJacky.com');
 assert.equal(SHOP_EMAIL_HREF,'mailto:service@wujacky.com');
});

test('contact area and footer show the shop email, and LINE links stay as they were',()=>{
 for(const page of ['index.html','shop.html']){
  const html=read(page);
  assert.equal(html.includes(header),true,page+' header');
  assert.equal(html.includes(`<span>${link}</span>`),true,page+' footer');
  assert.match(html,/data-contact-label="官方 LINE ↗"/);
  assert.match(html,/data-contact-label="LINE @WuJacky ↗"/);
  assert.deepEqual([...new Set(html.match(/href="https:\/\/(?:lin\.ee|line\.me)[^"]*"/g))],['href="'+LINE_CONTACT_URL+'"'],page+' LINE links all use the one confirmed address');
 }
 for(const page of ['backgrounds.html','map.html']){
  const html=read(page);
  assert.equal(html.includes(link),true,page+' footer');
  assert.match(html,/href="https:\/\/www\.instagram\.com\/jacky_wu1204\/"/);
  assert.match(html,/href="https:\/\/www\.facebook\.com\/share\/19uhjiGR8j\/"/);
 }
});

test('clause 12 of the purchase terms gets the shop email once, without rewriting the buyer email sentence',()=>{
 const zh='12. 交付方式｜若聯繫不上，將改寄至您下單時填寫的 Email。';
 const en='12. Delivery | If we cannot reach you, we email them to the address in your order.';
 assert.equal(clauseNeedsShopEmail(zh,11,16),true);
 assert.equal(clauseNeedsShopEmail(en,11,16),true);
 assert.equal(clauseNeedsShopEmail('7. 同一 Email 在 30 天內',6,16),false);
 assert.equal(clauseNeedsShopEmail('12. 已含 service@WuJacky.com',11,16),false);
 assert.equal(clauseNeedsShopEmail('2. 短條款',1,2),false);
 const cm=read('checkout.mjs');
 assert.match(cm,/clauseNeedsShopEmail\(line,i,lines\.length\)/);
 assert.match(cm,/a\.href=SHOP_EMAIL_HREF/);
 assert.match(cm,/a\.textContent=SHOP_EMAIL_TEXT/);
 assert.match(read('checkout-preview.mjs'),/將改寄至您下單時填寫的 Email/);
 assert.match(read('checkout-preview.mjs'),/we email them to the address in your order/);
});
