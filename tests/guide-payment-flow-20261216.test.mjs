import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paymentGroups} from '../guide.mjs';

const html=readFileSync(new URL('../guide.html',import.meta.url),'utf8');
const section=id=>{const s=html.slice(html.indexOf(`<section id="${id}"`));return s.slice(0,s.indexOf('</section>'))};

test('購買須知付款方式：開 8591 時港幣組列出 8591 香港區（與結帳頁一致）',()=>{
 const g=paymentGroups({payment_methods:['bank','p8591','payme']},true);
 const hk=g.overseas.find(([cur])=>cur.includes('港幣'));
 assert.ok(hk,'港幣組存在');
 assert.ok(hk[1].includes('8591 香港區'));
 assert.ok(g.taiwan.includes('8591 台灣區'));
 const en=paymentGroups({payment_methods:['p8591']},false);
 assert.ok(en.overseas.some(([,m])=>m.includes('8591 (Hong Kong)')));
});
test('沒開 8591 時不列香港區，不新增未啟用的付款方式',()=>{
 const g=paymentGroups({payment_methods:['bank','payme']},true);
 assert.ok(g.overseas.every(([,m])=>!m.includes('8591 香港區')));
 assert.deepEqual(paymentGroups({payment_methods:[]},true),{taiwan:[],overseas:[]});
});
test('結帳頁也用同一個條件列 8591 香港區',()=>{
 const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(src,/key==='hkd'&&open\.includes\('p8591'\)\?\[\.\.\.base,P8591_HK\]/);
});
test('購買流程第 ③ 步依付款方式分三種：網站回報／8591 免回報／海外 LINE 報價',()=>{
 const flow=section('flow');
 assert.match(flow,/轉帳、無卡存款、LINE Pay：依訂單頁的收款資訊付款，再回到訂單頁回報付款/);
 assert.match(flow,/8591（台灣區、香港區）：在本店開立的 8591 專屬賣場完成購買，不需要在網站回報/);
 assert.match(flow,/港幣、人民幣、令吉、美元：依本店透過官方 LINE 送出的報價付款/);
 assert.match(flow,/data-clauses="7"/);
});
test('FAQ「付款後多久收到」分開核對（第 10 條）與交付（第 11 條），不自行寫時數',()=>{
 const faq=section('faq');
 const item=faq.slice(faq.indexOf('付款後多久收到'),faq.indexOf('</details>',faq.indexOf('付款後多久收到')));
 assert.match(item,/data-clauses="10,11"/);
 assert.match(item,/付款核對（從回報付款起算，第 10 條）/);
 assert.match(item,/確認收款後才開始計算交付時間（第 11 條）/);
 assert.doesNotMatch(item.replace(/data-clauses="[^"]*"/,''),/\d+\s*小時/);
});
