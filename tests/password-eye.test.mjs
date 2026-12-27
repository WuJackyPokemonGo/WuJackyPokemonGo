import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('會員頁密碼欄有 👀：可切換顯示、有中英文說明、送出時藏回去',()=>{
 const eye=src('password-eye.mjs'),acc=src('account.mjs'),css=src('checkout.css');
 assert.match(eye,/input\[type="password"\]/);assert.match(eye,/b\.textContent=shown\?'🙈':'👀'/);
 assert.match(eye,/input\.type=shown\?'text':'password'/);
 assert.match(eye,/addEventListener\('submit',\(\)=>set\(false\),true\)/);
 assert.match(eye,/aria-pressed/);
 assert.match(acc,/addPasswordToggles\(document,shown=>shown\?tr\('隱藏密碼','Hide password'\):tr\('顯示密碼','Show password'\)\)/);
 assert.match(acc,/function translate\(\)\{relabelEyes\(\);/);
 assert.match(css,/\.pw-eye\{/);
});
test('會員頁登入下方有「還沒有會員？免費註冊 →」，註冊下方有「已經有會員？登入 →」，點了切換分頁',()=>{
 const html=src('account.html'),acc=src('account.mjs');
 assert.match(html,/還沒有會員？<\/span><button id="toSignUp" type="button"[^>]*data-en="Sign up free →">免費註冊 →/);
 assert.match(html,/已經有會員？<\/span><button id="toSignIn" type="button"[^>]*>登入 →/);
 assert.match(acc,/\$\('toSignUp'\)\.onclick=\(\)=>jump\(true\);\$\('toSignIn'\)\.onclick=\(\)=>jump\(false\)/);
});

test('signed-in page offers a way back to the shop when the cart is empty',()=>{
 const html=src('account.html'),acc=src('account.mjs');
 assert.match(html,/<a id="goShop" class="button" href="shop\.html" hidden data-zh="去逛商品 →" data-en="Browse products →">/);
 assert.match(acc,/\$\('goCheckout'\)\.hidden=!hasCart;\$\('goShop'\)\.hidden=hasCart;/);
});

test('members check out with their saved details and edit them on the account page',async()=>{
 const html=src('account.html'),acc=src('account.mjs'),co=src('checkout.html'),rv=src('checkout-review.html'),cm=src('checkout.mjs');
 for(const page of [co,rv]){assert.doesNotMatch(page,/update_profile|同時更新會員資料/);assert.match(page,/<p id="profileLockNote" class="small" hidden>.*<a href="account\.html"[^>]*>到會員頁修改 →<\/a>/)}
 assert.match(cm,/f\[k\]\.readOnly=true;f\[k\]\.classList\.add\('locked'\)\}\$\('profileLockNote'\)\.hidden=false;/);
 assert.doesNotMatch(cm,/updateProfile/);
 assert.match(html,/<button id="editProfile" type="button" class="secondary"[^>]*>編輯資料<\/button>/);
 assert.match(html,/<form id="profileForm" novalidate hidden>/);
 assert.doesNotMatch(html.match(/<form id="profileForm"[\s\S]*?<\/form>/)[0],/name="email"/);
 assert.match(acc,/captcha:kind==='change'\|\|kind==='profile'\|\|/);
 assert.match(acc,/members\.updateProfile\(Object\.fromEntries\(new FormData\(f\)\)\)/);
 const {checkFields}=await import('../form-errors.mjs');
 assert.deepEqual(checkFields('profile',{line_name:'',line_id:'x'.repeat(101)}),[{name:'line_name',code:'required'},{name:'line_id',code:'too_long'}]);
 assert.deepEqual(checkFields('profile',{line_name:'阿明',line_id:'',fb_name:''}),[]);
});

test('order confirmation shows contact, notes, payment, total and items before submitting',()=>{
 const co=src('checkout.html'),rv=src('checkout-review.html'),cm=src('checkout.mjs');
 for(const page of [co,rv]){assert.match(page,/<dialog id="emailConfirm" class="order-confirm"[^>]*><h3 id="confirmTitle"[^>]*>請確認訂單<\/h3><div id="confirmBody"/);assert.match(page,/id="emailOk" type="button"[^>]*>確認無誤，送出</);assert.doesNotMatch(page,/emailConfirmValue/)}
 // B-UNIT-GUARANTEE 12/17：明細一律展開，標款數與件數（細節在 tests/unit-display.test.mjs）。
 assert.match(cm,/det\.open=true;/);
 assert.doesNotMatch(cm,/CONFIRM_OPEN_MAX/);
 for(const label of ["'聯絡資訊'","'💳 '+tr('付款方式'","'💰 '+tr('總金額'","tr('備註'","'email-row'"])assert.ok(cm.includes(label),label);
 assert.match(cm,/function confirmEmail\(payload\)\{confirmSummary\(payload\);/);
});

test('terms: three key points shown, full terms folded, agreement box highlighted',()=>{
 const cm=src('checkout.mjs');
 for(const page of [src('checkout.html'),src('checkout-review.html')]){
  assert.match(page,/<ul class="terms-key"><li[^>]*>買到的是什麼：單隻商品每件交付 1 個 Mini PTC 帳號[^<]*每套交付的帳號數以商品明細為準/);
  assert.match(page,/data-en="What you get: Each single-Pokémon item includes one Mini PTC account[^"]+number of accounts per bundle/);
  assert.doesNotMatch(page,/每件\s*=\s*1 個俱樂部|each item = 1 Pokémon Trainer Club/i);
  assert.match(page,/>保證什麼：商品名稱或說明明列的條件均有保證。色違（Shiny）、百（Hundo）及特殊尺寸（XXL／XXS）的認定請見完整條款第 3 條/);
  assert.match(page,/item name or description\. See clause 3/);
  assert.match(page,/data-tag-zh="保證什麼：商品名稱、說明或色違標籤明列的條件均有保證/,'條款有寫時才用');
  assert.match(page,/data-tag-en="[^"]*item name, description or Shiny tag\. See clause 3/);
  assert.doesNotMatch(page,/說明或標籤|description or tags/,'只有色違標籤算保證');
  assert.doesNotMatch(page,/名稱有色違|only when the name says so/);
  assert.match(page,/>付款前須知：轉帳、無卡存款、LINE Pay 請於下單後 1 小時內付清（以實際入帳時間為準），並於下單後 2 小時內回報付款；2 小時仍未回報會自動取消/);
  assert.match(page,/<details class="terms-fold"><summary id="termsSummary">查看完整條款<\/summary><ol id="terms" class="terms"><\/ol><\/details>/);
  assert.match(page,/<label class="check terms-accept"><input name="accepted_terms"/);
 }
 assert.match(cm,/\$\('termsSummary'\)\.textContent=tr\(`查看完整條款（共 \$\{lines\.length\} 條）`/);
});

test('色違保證：購買須知 06 節寫明色違標籤、「含色違」例外，其他標籤不算（條款第 3 條有寫才顯示）',()=>{
 const g=src('guide.html');
 assert.match(g,/data-tag-zh="有「色違」標籤的單隻商品和套組都保證為異色；說明標「含色違」的，只保證逐隻標明的那幾隻。其他標籤不算異色保證/);
 assert.match(g,/with the Shiny tag is guaranteed shiny; if the description says &quot;includes shiny&quot;, only the Pokémon marked individually are\. Other tags are not a shiny guarantee/);
});

test('網站不寫付款核對要幾小時（條款第 10 條改為由專人核對）',()=>{
 const files=['checkout.html','checkout-review.html','guide.html','shop.html','index.html','account.html','checkout.mjs','checkout-service.mjs','account.mjs','guide.mjs','storefront.mjs','storefront-locale.mjs','storefront-translations.mjs','checkout-admin-ui.mjs','order-focus.mjs','today-ui.mjs'];
 for(const f of files)assert.doesNotMatch(src(f),/(?:12|24|48) ?小時內(?:完成)?核對|通常(?:可於)? ?12 ?小時|(?:verify|check)[^.<]{0,60}within (?:12|24)|usually within 12/i,f);
 // 後台設定的「預計核對小時」不顯示給客人，後台說明也要這樣寫
 assert.match(src('checkout-admin-ui.mjs'),/回報後預計核對小時（1–72，目前不顯示給客人；已回報的訂單保留到你核對完）','report_hold_hours',1,72/);
 for(const f of ['checkout.mjs','checkout-service.mjs','account.mjs','guide.mjs'])assert.doesNotMatch(src(f),/report_hold_hours/,f);
});

test('payment methods grouped by currency; eBay, USDT and crypto removed',async()=>{
 const {CURRENCY_GROUPS,OTHER_METHODS,TAIWAN_METHODS}=await import('../checkout-service.mjs');
 assert.deepEqual(CURRENCY_GROUPS.map(g=>[g[0],g[3].map(m=>m[0])]),[['hkd',['alipay_hk','payme','fps']],['cny',['alipay_cn','wechat']],['myr',['tng']],['usd',['paypal','wise','binance']]]);
 assert.deepEqual(OTHER_METHODS.map(m=>m[0]),['alipay_hk','payme','fps','alipay_cn','wechat','tng','paypal','wise','binance']);
 for(const gone of ['ebay','usdt','crypto'])assert.ok(!OTHER_METHODS.some(m=>m[0]===gone),gone);
 assert.deepEqual(TAIWAN_METHODS.map(m=>m[0]),['bank','cardless','cardless2','p8591','linepay']);
 for(const page of [src('checkout.html'),src('checkout-review.html')]){assert.match(page,/>🇹🇼 新台幣（TWD）</);assert.match(page,/<details id="otherCurrencies" class="other-currencies"><summary[^>]*>其他幣種（港幣／人民幣／令吉／美元）<\/summary><div id="currencyGroups"><\/div><\/details>/);assert.doesNotMatch(page,/需先聯繫，點開選擇/);assert.doesNotMatch(page,/otherDetails|otherMethods/)}
});

test('8591 台灣區／香港區：港幣組多一個 8591 香港區，送出時仍是 p8591＋區別',async()=>{
 const {P8591_HK,is8591Choice,orderMethodName,p8591Region,TAIWAN_METHODS}=await import('../checkout-service.mjs');
 assert.deepEqual(P8591_HK,['p8591_hk','8591 香港區','8591 (Hong Kong)']);
 assert.deepEqual(TAIWAN_METHODS.find(m=>m[0]==='p8591').slice(1),['8591 台灣區','8591 (Taiwan)']);
 assert.ok(is8591Choice('p8591')&&is8591Choice('p8591_hk')&&!is8591Choice('payme'));
 assert.equal(p8591Region({p8591:{}}),'tw','old orders = Taiwan');assert.equal(p8591Region({p8591:{region:'hk'}}),'hk');
 assert.deepEqual(orderMethodName('p8591','hk'),['8591 香港區','8591 (Hong Kong)']);assert.deepEqual(orderMethodName('p8591'),['8591 台灣區','8591 (Taiwan)']);assert.deepEqual(orderMethodName('payme'),['港幣 PayMe','PayMe (HKD)']);
 const cm=src('checkout.mjs');
 assert.match(cm,/key==='hkd'&&open\.includes\('p8591'\)\?\[\.\.\.base,P8591_HK\]:base/,'HK listing only when 8591 is enabled');
 assert.match(cm,/\$\('methodNote'\)\.after\(field,amounts\);tw\.replaceChildren\(\);groups\.replaceChildren\(\);/,'field moved back before the groups are cleared');
 assert.match(cm,/includes\(method==='p8591_hk'\?'p8591':method\)/,'HK listing can be submitted');
 assert.doesNotMatch(cm,/(?<![\w.])method==='p8591'/,'every 8591 check covers both regions');
 const {checkFields}=await import('../form-errors.mjs');assert.ok(checkFields('order',{p8591_member:'x'},{method:'p8591_hk'}).some(e=>e.name==='p8591_member'));
});
