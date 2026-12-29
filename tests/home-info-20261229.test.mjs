// 首頁「付款、交付與保固」。實際畫面見 scripts/home-info-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {openPayments,readPayments} from '../home-info.mjs';
import {labels,t} from '../storefront-locale.mjs';import {additionalLocales,translatedLabel} from '../storefront-translations.mjs';import {purchaseRows} from '../purchase-info.mjs';import {paymentGroups} from '../guide.mjs';import {createCheckoutService} from '../checkout-service.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),html=read('index.html'),box=/<section id="homeInfo"[\s\S]*?<\/section>/.exec(html)?.[0]??'';
const texts=[...box.matchAll(/>([^<>]+)</g)].map(m=>m[1].trim()).filter(Boolean),all=['bank','cardless','cardless2','p8591','linepay','paypal','fps'];

test('只列設定裡目前開放的台灣付款方式；第二家無卡存款不重複；和購買須知一致',()=>{
 assert.deepEqual(openPayments({enabled:true,payment_methods:all}),['轉帳／匯款','無卡存款','8591 台灣區','LINE Pay']);assert.deepEqual(openPayments({enabled:true,payment_methods:['linepay','paypal']}),['LINE Pay']);
 for(const m of [all,['bank'],['cardless2','wechat'],['p8591']])assert.deepEqual(openPayments({enabled:true,payment_methods:m}),paymentGroups({payment_methods:m},true).taiwan);
});
test('設定缺少、格式不對、沒開放結帳、沒有台灣的方式：不列，不猜',()=>{for(const c of [null,undefined,{},{enabled:true},{enabled:true,payment_methods:'bank'},{enabled:true,payment_methods:[]},{enabled:true,payment_methods:['new_one']},{enabled:true,payment_methods:['paypal']},{enabled:false,payment_methods:all}])assert.equal(openPayments(c),null,JSON.stringify(c))});
test('讀設定：正式站的回應外面包一層 data；一次請求、不帶會員身分、不送客人資料',async()=>{const got=[],config={enabled:true,payment_methods:['bank','linepay']},answer=async(url,o)=>{got.push([url,o]);return Response.json({data:config})};
 assert.deepEqual(await readPayments(answer),['轉帳／匯款','LINE Pay']);assert.equal(got.length,1);
 assert.match(got[0][0],/\/functions\/v1\/self-checkout$/);assert.deepEqual(JSON.parse(got[0][1].body),{action:'config',payload:{}});assert.equal(got[0][1].headers.Authorization,undefined);
 // 和結帳頁讀同一個回應，結果要一樣。
 const store={getItem:()=>null,setItem(){},removeItem(){}};assert.deepEqual(await createCheckoutService({fetcher:answer,session:store,local:store}).call('config'),config)});
test('讀不到、伺服器回錯誤、沒有 data 那一層：回 null，不丟錯誤',async()=>{for(const f of [async()=>{throw TypeError('x')},async()=>new Response('no',{status:503}),async()=>new Response('<html>'),async()=>Response.json(null),async()=>Response.json({error:'unknown'}),async()=>Response.json({enabled:true,payment_methods:['bank']})])assert.equal(await readPayments(f),null)});
test('位置在三張入口卡後、頁尾前；整區只有一個連結，到購買須知',()=>{const at=k=>html.indexOf(k);assert.ok(at('map.html"><span class="entry-pic"')<at('id="homeInfo"')&&at('id="homeInfo"')<at('<footer'));assert.deepEqual([...box.matchAll(/<a [^>]*href="([^"]*)"/g)].map(m=>m[1]),['guide.html'])});
test('只寫條款有的：24～48 小時、7 天；8591 與海外另外看購買須知；沒有最快、保證',()=>{
 assert.match(box,/>確認收款後預計 24～48 小時內</);assert.match(box,/<small>8591 與海外付款的時間請看購買須知<\/small>/);assert.match(box,/<small>海外付款請看購買須知<\/small>/);assert.ok(box.includes(purchaseRows({name:'x',description:''}).find(r=>r.key==='warranty').text[0]));assert.doesNotMatch(box,/最快|保證|馬上|立即/);
 const en=texts.map(k=>labels[k]).join(' ');assert.match(en,/24–48 hours/);assert.doesNotMatch(en,/guarantee|fastest|instant/i)});
test('九種語言都有：固定文字和付款方式名稱；數字沒有翻錯',()=>{assert.ok(texts.length>=9);
 for(const k of [...texts,'轉帳／匯款','無卡存款','8591 台灣區']){assert.ok(labels[k],'英文 '+k);for(const l of additionalLocales){const v=translatedLabel(k,l);assert.ok(v&&!/[\u4e00-\u9fff]/.test(l==='ja'?'':v),l+' '+k);assert.equal(t(k,l),v);for(const d of ['24','48','8591'])assert.equal(v.includes(d),k.includes(d),l+' '+k);if(k.includes('7 天'))assert.match(v,/7/)}}});
