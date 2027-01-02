// 2027-01-02 賣場畫面：詳情購買列留白、分類換行、空的最近新庫存、購物車用語、未付款上限、卡片對齊、點擊範圍、標題平衡、按鈕順序、英文排序。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orderRules,ruleText} from '../order-rules.mjs';
import {translatedLabel} from '../storefront-translations.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('詳情購買列高度寫進 CSS 變數，對話框底部留白，標題避免單字掉行',()=>{
 const js=read('storefront.mjs'),css=read('site-refresh.css')+read('storefront.css');
 assert.match(js,/function syncDetailBuyBar\(\)/);
 assert.match(js,/--detail-buy-bar/);
 assert.match(css,/padding-bottom:calc\(var\(--detail-buy-bar,132px\) \+ 8px\)/);
 assert.match(css,/text-wrap:balance/);
 assert.match(css,/#detailDialog \.detail-layout\{display:grid;grid-template-columns:minmax\(0,1\.05fr\) minmax\(280px,\.95fr\)/);
 assert.match(read('shop.html'),/class="detail-layout"/);
});

test('手機分類與圖鑑統計改為換行，分類與查看詳情至少 44px',()=>{
 const css=read('site-refresh.css'),theme=read('site-theme.css');
 assert.match(css,/#filters\.filters,#filters\.filters\.expanded\{flex-wrap:wrap;overflow:visible/);
 assert.match(css,/#filters \.chip\{flex:0 1 auto;min-height:44px/);
 assert.match(css,/card-detail-link[^}]*min-height:44px/);
 assert.match(theme,/flex-wrap:wrap/);
 assert.doesNotMatch(theme,/統計按鈕可以左右滑/);
});

test('最近新庫存沒有商品時不放進分類列',()=>{
 assert.match(read('storefront.mjs'),/return counts\.get\(RECENT_STOCK_TAG\)\?\[RECENT_STOCK_TAG,\.\.\.rest\]:rest/);
});

test('購物車改稱種商品，未登入時寫明結帳前要登入；四種語言一致',()=>{
 const src=read('storefront.mjs');
 assert.match(src,/✅ 可結帳（\{n\} 種商品）/);
 assert.match(src,/✅ 可在登入後結帳（\{n\} 種商品）/);
 assert.match(src,/登入後結帳 →/);
 assert.match(src,/結帳前需先登入會員。/);
 assert.doesNotMatch(src,/可以直接結帳（\{n\} 件）/);
 assert.equal(translatedLabel('✅ 可結帳（{n} 種商品）','ja'),'✅ 会計できる（{n} 種類）');
 assert.equal(translatedLabel('✅ 可結帳（{n} 種商品）','th'),'✅ ชำระเงินได้ ({n} รายการสินค้า)');
 assert.equal(translatedLabel('✅ 可在登入後結帳（{n} 種商品）','ja'),'✅ ログイン後に会計できます（{n} 種類）');
 assert.equal(translatedLabel('登入後結帳 →','th'),'เข้าสู่ระบบเพื่อชำระเงิน →');
 assert.equal(translatedLabel('結帳前需先登入會員。','ja'),'会計の前に会員ログインが必要です。');
 assert.equal(translatedLabel('結帳前需先登入會員。','th'),'ต้องเข้าสู่ระบบสมาชิกก่อนชำระเงิน');
});

test('加入購物車提示約 2.5 秒；手機寫在購物車列文字裡，桌機不擋可點元素',()=>{
 const js=read('storefront.mjs'),css=read('site-refresh.css'),html=read('shop.html');
 assert.match(js,/已加入：/);
 assert.match(js,/setTimeout\(\(\)=>\{addedName='';paintCartCount\(\)\},2500\)/);
 assert.match(js,/setTimeout\(\(\)=>\{box\.hidden=true\},2500\)/);
 assert.match(js,/catalogMessage'\)\?\.addEventListener\('click'/);
 assert.match(html,/id="cartCount" aria-live="polite"/);
 assert.match(css,/#cartCount\.cart-added\{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/);
 assert.match(css,/body\.shop-page \.catalog-message\{cursor:pointer;pointer-events:none/);
 assert.doesNotMatch(css,/catalog-message\{left:12px;right:12px;transform:none/);
});

test('結帳條款未付款上限：設定有數字用設定，沒有就讀公開條款，不寫死',()=>{
 assert.equal(orderRules({max_unpaid_per_buyer:1}).maxUnpaid,1);
 assert.equal(orderRules({terms_zh:'每位買家同時最多保有 1 筆未付款訂單'}).maxUnpaid,1);
 assert.equal(orderRules({terms_en:'Each buyer may have only 1 unpaid order at a time'}).maxUnpaid,1);
 assert.equal(orderRules({}).maxUnpaid,null);
 assert.match(ruleText('limits',{max_units:20,terms_zh:'最多保有 1 筆未付款'})[0],/最多 1 筆未付款訂單/);
 assert.match(read('checkout.mjs'),/applyRules\(document,config,locale==='zh'\)/);
});

test('商品卡預留標籤高度，售完與請洽詢也走同一套按鈕列；詳情立即購買在加入購物車前面',()=>{
 const css=read('site-refresh.css'),html=read('shop.html'),js=read('storefront.mjs');
 assert.match(css,/body\.shop-page \.product-tags\{min-height:46px/);
 assert.match(css,/body\.shop-page:not\(\.catalog-searching\) \.card-purchase\{margin-top:auto/);
 assert.match(css,/body\.shop-page:not\(\.catalog-searching\) \.card-actions,[\s\S]*min-height:148px/);
 assert.match(js,/actions\.classList\.add\('card-actions-duo'\)/);
 assert.match(html,/<button id="buyNow" class="btn buy-now"[^>]*>立即購買<\/button><button id="addCart"/);
});

test('手機購買按鈕與桌機分類、查看詳情至少 44px；商品標題用 keep-all 避免詞中斷行',()=>{
 const css=read('site-refresh.css');
 assert.match(css,/body\.shop-page \.card-actions \.btn,[\s\S]*min-height:44px/);
 assert.match(css,/body\.shop-page #filters \.chip\{min-height:44px/);
 assert.match(css,/body\.shop-page \.card-actions-duo \.card-detail-link\{min-height:44px/);
 assert.match(css,/word-break:keep-all;overflow-wrap:break-word;line-break:strict;text-wrap:pretty/);
});

test('詳情標題與其他商品名稱沿用 keep-all，數量按鈕至少 44px',()=>{
 const css=read('site-refresh.css'),checkout=read('checkout.css');
 assert.match(css,/#detailDialog #detailName\{word-break:keep-all;overflow-wrap:break-word;line-break:strict;text-wrap:pretty\}/);
 assert.match(css,/#detailDialog \.qty button\{[^}]*width:44px;min-width:44px;height:44px;min-height:44px/);
 assert.match(css,/#cartDialog \.cartitem-info strong/);
 assert.match(css,/body\.shop-page:not\(\.catalog-searching\) \.card-purchase\{[^}]*height:70px/);
 assert.match(read('backgrounds.css'),/\.cardname,\.english\{[^}]*word-break:keep-all/);
 assert.match(css,/#cartDialog \.cartitem-info strong\{display:block;word-break:normal;line-break:strict;overflow-wrap:anywhere;text-wrap:pretty\}/);
 assert.match(checkout,/\.item strong\{display:block;word-break:normal;line-break:strict;overflow-wrap:anywhere;text-wrap:pretty\}/);
 assert.match(checkout,/\.confirm-line>span:first-child\{display:block;min-width:0;word-break:normal;line-break:strict;overflow-wrap:anywhere;text-wrap:pretty\}/);
 assert.match(checkout,/\.confirm-items li>\.confirm-line\{flex:1 1 0;min-width:0\}/);
 assert.match(checkout,/\.confirm-items \.confirm-price\{flex:none\}/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/scrollWidth-clientWidth|scrollWidth - clientWidth/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/selectNodeContents/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/checkout-review\.html/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/listen\(0,'127\.0\.0\.1'/);
 assert.doesNotMatch(read('scripts/measure-name-overflow.mjs'),/host-resolver-rules|MAP wujacky\.com/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/confirmAll/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/confirmEach/);
 assert.match(read('scripts/measure-name-overflow.mjs'),/toast/);
 assert.match(read('checkout.css'),/\.layout,\.layout>\*,\.card,#items,\.item,\.item strong/);
});

test('手機排序選單維持整列，避免英文 Recommended 被截斷',()=>{
 const css=read('site-refresh.css');
 assert.match(css,/body\.home-page \.toolbar select\{grid-column:1\/-1/);
 assert.doesNotMatch(css,/minmax\(92px,32%\)/);
});
