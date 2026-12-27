// 第二波整合：各支的改動要同時存在，而且套用後台設定後不會互相蓋掉。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {applyRules,ruleText} from '../order-rules.mjs';import {purchaseRows} from '../purchase-info.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),CONFIG={hold_minutes:60,report_grace_minutes:60,max_units:20,max_unpaid_per_buyer:1};
test('結帳頁條款摘要：套用設定後，內容、保證、風險、付款期限、下單限制五行都在，只有兩行由設定帶入',()=>{
 for(const f of ['checkout.html','checkout-review.html']){
  const list=read(f).match(/<ul class="terms-key">[\s\S]*?<\/ul>/)[0],rows=[...list.matchAll(/<li([^>]*)>([^<]*)<\/li>/g)].map(m=>({dataset:{rule:/data-rule="(\w+)"/.exec(m[1])?.[1]},textContent:m[2]}));
  applyRules({querySelectorAll:()=>rows.filter(r=>r.dataset.rule)},CONFIG,true);const t=rows.map(r=>r.textContent);
  assert.deepEqual(t.map(x=>x.split('：')[0]),['買到的是什麼','保證範圍以下方條款為準。','帳號風險','付款前須知','下單限制'],f);assert.match(t[2],/可能受限或停權/);assert.match(t[3],/1 小時內付清[\s\S]*2 小時/);assert.match(t[4],/20 件/);
 }
});
test('改密碼那一題、期限文字、保固與風險、商品標示、後台搜尋修正都在，打包檔也是新的',()=>{
 const guide=read('guide.html');assert.match(guide,/id="faq-change-login"[\s\S]*可以，兩項都能自己改/);assert.match(guide,/data-rule="cancel"/);
 assert.match(ruleText('pay',CONFIG)[0],/1 小時/);assert.match(ruleText('report',CONFIG)[0],/2 小時/);
 assert.deepEqual(purchaseRows({name:'x',description:''}).map(r=>r.key),['contents','delivery','warranty','risk','random']);
 assert.match(read('scripts/catalog-jsonld.mjs'),/OfferCatalog/);
 assert.match(read('checkout-admin-ui.mjs'),/memberSeq/);
 for(const [f,s] of [['storefront','店家保固'],['cloud-admin','按 Enter 查詢'],['checkout','同一個網路']]){const b=read(`assets/${f}.bundle.js`);assert.ok(b.includes(s)||b.includes([...s].map(c=>c>'~'?'\\u'+c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0'):c).join('')),f)}
});
