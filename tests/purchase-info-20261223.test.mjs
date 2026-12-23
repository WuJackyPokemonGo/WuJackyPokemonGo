import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {deliveryHours,purchaseRows} from '../purchase-info.mjs';import {setLocale,tr,trf} from '../storefront-locale.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const terms='10. 付款核對｜收到付款回報後，本店會於 24 小時內核對並排單，通常可於 12 小時內完成核對。\n11. 交貨時間與逾時退款｜自本店確認收款起，預計於 24～48 小時內交貨，通常可提早完成。';
const config={terms_zh:terms,allow_guest_checkout:false},keys=r=>r.map(x=>x.key),row=(r,k)=>r.find(x=>x.key===k);
const single={name:'皮卡丘-測試',name_en:'Pikachu',description:''},set={name:'冠軍色背八種各一',name_en:'Champion Set',description:'說明\n\n📦 每隻寶可夢各 1 個帳號'};
test('delivery hours come from the live terms, and reworded terms give no number',()=>{
 assert.deepEqual(deliveryHours(config),{min:24,max:48,check:24});
 assert.deepEqual(deliveryHours({terms_zh:terms.replace('24～48','12-36')}),{min:12,max:36,check:24},'follows an edited clause');
 for(const c of [null,{},{terms_zh:'1. 預計交貨時間：1–2 天，實際依供應狀況'},{terms_zh:terms.split('\n')[1]}])assert.equal(deliveryHours(c),null);
 const r=row(purchaseRows(single,{config:{terms_zh:'x'},buyable:true}),'time');assert.doesNotMatch(r.text[0]+r.text[1],/\d/);
});
test('rows follow the product and what the buyer can do now',()=>{
 assert.deepEqual(keys(purchaseRows(single,{config,buyable:true})),['contents','delivery','time','account']);
 assert.deepEqual(keys(purchaseRows(single,{config,buyable:true,signedIn:true})),['contents','delivery','time']);
 assert.deepEqual(keys(purchaseRows(single,{config:{...config,allow_guest_checkout:true},buyable:true})),['contents','delivery','time']);
 assert.deepEqual(keys(purchaseRows(single,{config})),['contents','delivery'],'items that need a LINE inquiry get no time or checkout line');
 assert.match(row(purchaseRows(single),'contents').text[0],/每件 1 個 Mini PTC 帳號/);
 const s=row(purchaseRows(set),'contents');assert.deepEqual(s.note,['每套交付 8 個帳號（每隻寶可夢各 1 個帳號）','Each set delivers 8 accounts (one per Pokémon)']);assert.doesNotMatch(s.text[0],/每件 1 個/);
 for(const p of [null,{...set,description:''}])assert.match(row(purchaseRows(p),'contents').text[0],/帳號數以商品說明為準/);
});
test('every line exists in all nine languages with its numbers filled in',()=>{
 const all=[single,set,null].flatMap(p=>[...purchaseRows(p,{config,buyable:true}),...purchaseRows(p,{config:null,buyable:true})]).flatMap(r=>[r.label,r.text]).concat([['買了會收到什麼','What you will receive'],['註冊／登入','Sign up / Sign in']]);
 try{for(const lang of ['ja','ko','vi','th','id','es','pt'])for(const t of all){setLocale(lang);const out=trf(...t);if(!['Checkout'].includes(t[1]))assert.notEqual(out,trf(t[1],t[1],t[2]),lang+' '+t[0]);assert.doesNotMatch(out,/\{\w+\}|undefined/)}
 for(const t of all){setLocale('en');assert.equal(tr(t[0],t[1]),t[1])}}finally{setLocale('zh')}
});
test('the box sits below the buy buttons in the item view and below checkout in the cart',()=>{const js=read('storefront.mjs');
 assert.match(js,/paintPurchaseInfo\('detailInfo',\$\('buyNow'\),active,canBuyNow\(active\)\)/);assert.match(js,/paintPurchaseInfo\('cartInfo',\$\('checkoutHint'\),null,true\)/);
});
