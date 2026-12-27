import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {purchaseRows} from '../purchase-info.mjs';import {setLocale,tr} from '../storefront-locale.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const config={terms_zh:'11. 交貨時間與逾時退款｜自本店確認收款起，預計於 24～48 小時內交貨。',allow_guest_checkout:false},keys=r=>r.map(x=>x.key),row=(r,k)=>r.find(x=>x.key===k);
const single={name:'皮卡丘-測試',name_en:'Pikachu',description:''},set={name:'冠軍色背八種各一',name_en:'Champion Set',description:'說明\n\n📦 每隻寶可夢各 1 個帳號'};
test('no delivery time in the box, only a link to the buying guide (12/14 rule)',()=>{const js=read('storefront.mjs'),src=read('purchase-info.mjs');
 for(const p of [single,set,null])for(const buyable of [true,false]){const text=JSON.stringify(purchaseRows(p,{config,buyable}));assert.doesNotMatch(text,/小時|hours?\b|\btime/i)}
 assert.doesNotMatch(src,/terms_zh|小時|key:'time'/);assert.doesNotMatch(js,/deliveryHours/);assert.doesNotMatch(read('storefront-locale.mjs')+read('storefront-translations.mjs'),/小時內交貨/);
 assert.match(js,/tr\('交貨時間請看購買須知 ↗','Delivery times: see Before you buy ↗'\),'guide-link'\);guide\.href=guideHref\('#faq-delivery'\)/);
 assert.match(read('guide.html'),/<details id="faq-delivery" class="g-faq"><summary data-zh="付款後多久收到？"[\s\S]{0,700}data-clauses="[\d,]*11/,'the linked question shows the delivery clause');
});
test('items without a photo: larger badge and a reference-only line',()=>{const css=read('storefront.css'),js=read('storefront.mjs');
 const badge=/\.preview-badge\{([^}]*)\}/.exec(css)[1];assert.ok(Number(/font-size:(\d+)px/.exec(badge)[1])>=13);assert.match(badge,/background:#0b1e38;/,'solid, not see-through');
 assert.match(js,/if\(!p\.images\.length\)\$\('detailGallery'\)\.append\(el\('p',tr\('圖片僅供參考，以名稱及說明為準。'/);
});
test('rows follow the product and what the buyer can do now',()=>{
 assert.deepEqual(keys(purchaseRows(single,{config,buyable:true})),['contents','delivery','warranty','risk','random','account']);
 assert.deepEqual(keys(purchaseRows(single,{config,buyable:true,signedIn:true})),['contents','delivery','warranty','risk','random']);
 assert.deepEqual(keys(purchaseRows(single,{config:{...config,allow_guest_checkout:true},buyable:true})),['contents','delivery','warranty','risk','random']);
 assert.deepEqual(keys(purchaseRows(single,{config})),['contents','delivery','warranty','risk','random'],'items that need a LINE inquiry get no checkout line');
 assert.match(row(purchaseRows(single),'contents').text[0],/每件 1 個 Mini PTC 帳號/);
 const s=row(purchaseRows(set),'contents');assert.deepEqual(s.note,['每套交付 8 個帳號（每隻寶可夢各 1 個帳號）','Each set delivers 8 accounts (one per Pokémon)']);assert.doesNotMatch(s.text[0],/每件 1 個/);
 for(const p of [null,{...set,description:''}])assert.match(row(purchaseRows(p),'contents').text[0],/帳號數以商品說明為準/);
 assert.deepEqual(keys(purchaseRows(null,{config,buyable:true})),['contents','delivery','account'],'cart stays short');
});
test('every line exists in all nine languages',()=>{
 const all=[single,set,null].flatMap(p=>purchaseRows(p,{config,buyable:true})).flatMap(r=>[r.label,r.text,...(r.links||[]).map(l=>l.text)]).concat([['買了會收到什麼','What you will receive'],['註冊／登入','Sign up / Sign in'],['交貨時間請看購買須知 ↗','Delivery times: see Before you buy ↗'],['圖片僅供參考，以名稱及說明為準。','Images are for reference only; the item name and description prevail.']]);
 try{for(const lang of ['ja','ko','vi','th','id','es','pt'])for(const t of all){setLocale(lang);const out=tr(...t);if(t[1]!=='Checkout')assert.notEqual(out,t[1],lang+' '+t[0]);assert.ok(out&&out!==t[0])}
 for(const t of all){setLocale('en');assert.equal(tr(t[0],t[1]),t[1])}}finally{setLocale('zh')}
});
test('the box sits below the buy buttons in the item view and below checkout in the cart',()=>{const js=read('storefront.mjs');
 assert.match(js,/paintPurchaseInfo\('detailInfo',\$\('buyNow'\),active,canBuyNow\(active\)\)/);assert.match(js,/paintPurchaseInfo\('cartInfo',\$\('checkoutHint'\),null,true\)/);
});
