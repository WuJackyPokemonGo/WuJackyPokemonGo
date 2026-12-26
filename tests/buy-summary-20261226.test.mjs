// 買前摘要（12/26）：商品詳情的保固、風險、隨機三行，結帳頁風險一行，改密碼那一題，圖鑑勾選框說明，空購物車。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {purchaseRows} from '../purchase-info.mjs';import {tr,setLocale} from '../storefront-locale.mjs';
import {page} from './checkout-page-harness.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),guide=read('guide.html'),rows=purchaseRows({name:'測試',description:''},{});
test('三行的連結都指到購買須知裡存在的段落，而且那一段引用對應的條款',()=>{
 const want={'#after-sales':/data-clauses="[\d,]*13/,'#faq-change-login':/data-clauses="13,14"/,'#risk':/data-clauses="2"/},seen=rows.flatMap(r=>(r.links||[]).map(l=>l.hash));assert.deepEqual(seen,Object.keys(want));
 for(const [hash,re] of Object.entries(want)){const at=guide.indexOf(`id="${hash.slice(1)}"`);assert.ok(at>0,hash);assert.match(guide.slice(at,guide.indexOf(hash.startsWith('#faq')?'</details>':'</section>',at)),re,hash)}
});
test('字句只寫條款有的：7 天店家保固、可能受限或停權、沒寫明的條件隨機；不寫交貨時間，也不說保證不停權',()=>{
 const t=k=>rows.find(r=>r.key===k).text.join(' ');assert.match(t('warranty'),/送出後起算 7 天店家保固/);assert.match(t('risk'),/禁止買賣帳號，帳號可能受限或停權/);assert.match(t('random'),/沒寫明的 IV、體型、等級等條件為隨機/);
 assert.doesNotMatch(JSON.stringify(rows),/小時|hour|保證不|never banned|safe/i);
 for(const f of ['checkout.html','checkout-review.html']){assert.equal((read(f).match(/>帳號風險：Pokémon GO 官方規範禁止買賣帳號，購買的帳號可能受限或停權。/g)||[]).length,1,f);assert.match(read(f),/Account risk: Pokémon GO's official rules prohibit/)}
});
test('改密碼或 Email 那一題：中英文都有，內容照定案文字',()=>{
 const d=guide.match(/<details id="faq-change-login"[\s\S]*?<\/details>/)[0];for(const s of ['可以，兩項都能自己改。請先確認能登入、寶可夢內容正確再改。改了之後 7 天店家保固照算，但自己改錯、忘記密碼或弄丟 Email 造成的問題不在保固內。','Yes, you can change both yourself.','are not covered.'])assert.ok(d.includes(s),s);
});
test('空購物車不顯示付款與條款；加入商品、有訂單時照常顯示',async()=>{
 const off=p=>p.$('contactCard').classList.contains('no-cart');
 const shop=await page({member:true,shop:true});assert.equal(off(shop),false,'有商品');
 const placed=await page({member:true,order:{}});assert.equal(off(placed),false,'有訂單');
 assert.match(read('checkout.css'),/#contactCard:is\(\.put-away,\.no-cart\)\{display:none\}/);
});
test('圖鑑和地圖：勾選框旁有說明位置，讀不到時有重試，七種語言都有',()=>{
 for(const f of ['backgrounds.html','map.html'])assert.match(read(f),/id="stockOnly"[\s\S]{0,400}<div id="stockOnlyNote" class="stock-note" role="status" hidden>/,f);
 const words=read('backgrounds-translations.mjs');for(const k of ['現在讀不到商品庫存，所以暫時不能篩選。','還在讀取商品庫存，讀完就能篩選。'])assert.equal(words.split(`'${k}':[`)[1].split(']')[0].split("','").length,7,k);
});
