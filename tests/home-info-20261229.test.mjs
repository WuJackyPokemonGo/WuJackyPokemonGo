// 首頁「付款、交付與保固」。實際畫面見 scripts/home-info-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {openPayments,readPayments} from '../home-info.mjs';
import {labels,t} from '../storefront-locale.mjs';import {additionalLocales,translatedLabel} from '../storefront-translations.mjs';import {purchaseRows} from '../purchase-info.mjs';import {paymentGroups} from '../guide.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),html=read('index.html'),box=/<section id="homeInfo"[\s\S]*?<\/section>/.exec(html)?.[0]??'';
const texts=[...box.matchAll(/>([^<>]+)</g)].map(m=>m[1].trim()).filter(Boolean),all=['bank','cardless','cardless2','p8591','linepay','paypal','fps'];

test('只列設定裡目前開放的付款方式；第二家無卡存款不重複；海外只列有開的幣種，和購買須知一致',()=>{
 assert.deepEqual(openPayments({enabled:true,payment_methods:all}),{taiwan:['轉帳／匯款','無卡存款','8591 台灣區','LINE Pay'],overseas:['HKD','USD']});
 assert.deepEqual(openPayments({enabled:true,payment_methods:['linepay']}),{taiwan:['LINE Pay'],overseas:[]});
 for(const m of [all,['bank'],['cardless2','wechat'],['p8591'],['tng','wise']]){const mine=openPayments({enabled:true,payment_methods:m}),guide=paymentGroups({payment_methods:m},true);assert.deepEqual(mine.taiwan,guide.taiwan);assert.deepEqual(mine.overseas,guide.overseas.map(([n])=>/（(\w+)）/.exec(n)[1]))}
});
test('設定缺少、格式不對、沒開放結帳、沒有認得的方式：不列，不猜',()=>{for(const c of [null,undefined,{},{enabled:true},{enabled:true,payment_methods:'bank'},{enabled:true,payment_methods:[]},{enabled:true,payment_methods:['new_one']},{enabled:false,payment_methods:all}])assert.equal(openPayments(c),null,JSON.stringify(c))});
test('讀設定：一次請求、不帶會員身分、不送客人資料；失敗回 null 不丟錯誤',async()=>{const got=[];
 const r=await readPayments(async(url,o)=>{got.push([url,o]);return Response.json({enabled:true,payment_methods:['bank']})});assert.deepEqual(r,{taiwan:['轉帳／匯款'],overseas:[]});assert.equal(got.length,1);
 assert.match(got[0][0],/\/functions\/v1\/self-checkout$/);assert.equal(JSON.parse(got[0][1].body).action,'config');assert.deepEqual(JSON.parse(got[0][1].body).payload,{});assert.equal(got[0][1].headers.Authorization,undefined);
 for(const f of [async()=>{throw TypeError('x')},async()=>new Response('no',{status:503}),async()=>new Response('<html>'),async()=>Response.json(null)])assert.equal(await readPayments(f),null)});
test('位置在最新上架後、三張入口卡前；三段都連到購買須知存在的段落',()=>{
 assert.ok(html.indexOf('id="newestProducts"')<html.indexOf('id="homeInfo"')&&html.indexOf('id="homeInfo"')<html.indexOf('id="entries"'));
 const links=[...box.matchAll(/href="guide\.html#([\w-]+)"/g)].map(m=>m[1]);assert.deepEqual(links,['payment','faq-delivery','after-sales']);for(const id of links)assert.ok(read('guide.html').includes(`id="${id}"`),id)});
test('只寫條款有的：24～48 小時、7 天；保固和商品頁同一句；沒有最快、保證',()=>{
 assert.match(box,/確認收款後預計 24～48 小時內交付/);assert.ok(box.includes(purchaseRows({name:'x',description:''}).find(r=>r.key==='warranty').text[0]));assert.doesNotMatch(box,/最快|保證|馬上|立即/);
 const en=texts.map(k=>labels[k]).join(' ');assert.match(en,/24–48 hours/);assert.doesNotMatch(en,/guarantee|fastest|instant/i)});
test('九種語言都有：固定文字和付款方式名稱；數字沒有翻錯',()=>{assert.ok(texts.length>=10);
 for(const k of [...texts,'台灣：','海外：','轉帳／匯款','無卡存款','8591 台灣區']){assert.ok(labels[k],'英文 '+k);for(const l of additionalLocales){const v=translatedLabel(k,l);assert.ok(v&&!/[\u4e00-\u9fff]/.test(l==='ja'?'':v),l+' '+k);assert.equal(t(k,l),v);for(const d of ['24','48','8591'])assert.equal(v.includes(d),k.includes(d),l+' '+k);if(k.includes('7 天'))assert.match(v,/7/)}}});
