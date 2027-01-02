import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {localizedDescription,translateDescriptionLine} from '../description-en.mjs';
const src=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const snap=JSON.parse(src('tests/fixtures/catalog-snapshot.json'));const items=Array.isArray(snap)?snap:snap.products;const sku=s=>items.find(p=>p.sku===s);
const CJK=/[\u4e00-\u9fff]/;
test('V4 P1-1 結帳頁 CLS：開頁就排好版面，不先藏聯絡卡、不等網路才插入登入提示',()=>{
 const js=src('checkout.mjs'),css=src('checkout.css');
 assert.match(js,/async function boot\(\)\{\$\('contactCard'\)\.classList\.add\('booting'\);/);
 assert.doesNotMatch(js.replace(/loadFailed=true;\$\('contactCard'\)\.hidden=true/,''),/\$\('contactCard'\)\.hidden=true/,'不再整塊藏起再顯示（只有載入失敗才收起聯絡卡）');
 assert.match(js,/function earlyLayout\(\)\{if\(preview\)return;members=createMemberService\(\{storage:localStorage\}\);/);
 assert.match(js,/else\{earlyGuest=true;\$\('signInNotice'\)\.hidden=false;guestView\(true\);\$\('lookupCard'\)\.hidden=true\}/);
 assert.match(js,/else if\(earlyGuest\)\{noticeMode\('guest'\);guestView\(false\);/,'設定允許訪客時同一張卡換文字（V4.2）');
 assert.match(js,/if\(!profile\)\$\('memberBar'\)\.hidden=true;/,'登入紀錄失效時收起會員列');
 assert.match(js,/if\(earlyGuest\)\{noticeMode\('failed'\);\$\('lookupCard'\)\.hidden=false\}/,'載入失敗：同一張卡改寫成載入失敗＋重新整理，恢復訂單查詢（V4.2）');
 assert.match(css,/#contactCard\.booting\{visibility:hidden\}/);
 // 付款狀態更新、錯誤訊息照舊：#message 不被隱藏，renderOrder 未動
 assert.match(src('checkout.html'),/<p id="message" role="status" aria-live="polite"><\/p>/);
});
test('V4 P1-2 圖鑑放大鈕：鈕裡只有圖，類型、待核對、⤢ 在鈕外；代用封面時名稱用封面上的字',()=>{
 const js=src('backgrounds.mjs');
 assert.match(js,/const zoomWrap=node\('div',null,'cardzoom-wrap'\);zoomWrap\.append\(zoom,type,node\('span','⤢','zoomhint'\)\)/);
 assert.match(js,/card\.append\(zoomWrap,open\)/);
 assert.match(js,/if\(pic\.classList\.contains\('reference-cover'\)\)zoom\.setAttribute\('aria-label',coverZoomLabel\(r\)\)/);
 assert.match(js,/const z=box\.closest\('\.cardzoom'\);if\(z\)z\.setAttribute\('aria-label',coverZoomLabel\(row\)\)/,'圖片載入失敗改封面時名稱同步');
 assert.match(js,/node\('span','','cover-mark'\)/,'WJ 標記改成裝飾');
 assert.match(src('site-refresh.css'),/\.cover-mark:before\{content:'WJ';content:'WJ'\/''\}/,'V4.2：WJ 標誌不給替代文字');
 assert.doesNotMatch(js,/visual\.setAttribute\('aria-hidden'/);
});
test('V4 P1-3 英文詳情：WJ-0052／0384／0351／0244／0382 不再出現中文交付說明與指定性別限制',()=>{
 for(const s of ['WJ-0052','WJ-0384','WJ-0351','WJ-0244','WJ-0382']){const p=sku(s);if(!p)continue;const en=localizedDescription(p,'en');
  assert.doesNotMatch(en,/帳號|指定性別|洽詢/,s+'：'+en);
  if(/📦/.test(p.description))assert.match(en,/📦 (Each set|All Pokémon|One account)/,s)}
 assert.match(localizedDescription(sku('WJ-0384'),'en'),/Gender cannot be chosen for Heatran\./);
 assert.match(localizedDescription(sku('WJ-0351'),'en'),/Gender cannot be chosen for this item\./);
 assert.match(localizedDescription(sku('WJ-0384'),'en'),/📦 Each set delivers 8 accounts/);
 // 中文照舊；看不懂的行原樣保留，不猜
 assert.equal(localizedDescription(sku('WJ-0384'),'zh'),sku('WJ-0384').description);
 assert.equal(translateDescriptionLine('・木守宮（英國國民信託背景）× 2',{}),'・Treecko (National Trust background) × 2','V4.2 套組明細');
 assert.equal(translateDescriptionLine('・木守宮（某某背景）× 2',{}),'・木守宮（某某背景）× 2','表裡沒有的詞整行不翻');
 assert.equal(translateDescriptionLine('其中某某某暫不接受指定性別，如有需求請先洽詢。',{}),'其中某某某暫不接受指定性別，如有需求請先洽詢。','認不得的寶可夢名不翻');
 // 中英並列的說明：英文行已寫的不重複，只補指定性別
 const p387=sku('WJ-0387');if(p387){const en=localizedDescription(p387,'en');assert.doesNotMatch(en,CJK);assert.match(en,/Gender cannot be chosen/)}
 assert.match(src('storefront.mjs'),/\$\('detailDescription'\)\.textContent=localizedDescription\(p,getLocale\(\)\)/);
});
test('V4 P1-3 全目錄：英文詳情仍含中文的商品只剩少數，且都是看不懂的商品明細行（不是交付或性別句）',()=>{
 const left=items.filter(p=>CJK.test(localizedDescription(p,'en')));
 assert.ok(left.length<=8,'剩 '+left.length);
 for(const p of left)assert.doesNotMatch(localizedDescription(p,'en'),/📦[^\n]*[\u4e00-\u9fff]|暫不接受指定性別/,p.sku);
});
test('V4 P1-4 手機：只有搜尋字時不重複顯示目前篩選列；排序選單整列以免英文被截斷',()=>{
 const css=src('site-refresh.css'),js=src('storefront.mjs');
 assert.match(css,/body\.home-page \.toolbar select\{grid-column:1\/-1/);
 assert.doesNotMatch(css,/minmax\(92px,32%\)/);
 assert.match(css,/body\.shop-page #activeFilters\.keyword-only\{display:none\}/);
 assert.match(js,/box\.classList\.toggle\('keyword-only',!!term&&!selected\.size&&!onlyStock\.checked&&!floor\.value&&!ceiling\.value\)/);
});
