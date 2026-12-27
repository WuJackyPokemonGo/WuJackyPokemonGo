// 會員中心 P0（12/17）：客人名單切換分頁要自動載入。
// 原因：切換分頁的 onclick 包在 run() 裡，畫面顯示時觸發的自動讀取又呼叫 run()，被 run 的鎖擋掉。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {memberError,MEMBER_FRESH_MS} from '../member-roster.mjs';
import {LEGACY_FRESH_MS} from '../customers-ui.mjs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('自動讀取不經過 run()（避免被切換分頁的鎖擋掉）', ()=>{
 const s=src('checkout-admin-ui.mjs');
 assert.doesNotMatch(s,/MutationObserver\(\(\)=>\{if\(!customersWs\.hidden\)run\(/);
 assert.match(s,/MutationObserver\(\(\)=>\{if\(!customersWs\.hidden\)autoMembers\(\)\}\)/);
 assert.match(s,/mload\.onclick=\(\)=>autoMembers\(\{force:true\}\)/);
 // 同一時間只送一次
 assert.match(s,/if\(memberLoading&&\(!force\|\|loadingQ===msearch\.value\.trim\(\)\)\)return memberLoading;/);
});
test('客人名單分頁先切畫面；舊版名單與 CRM 展開「更多」才讀', ()=>{
 const s=src('customers-ui.mjs');
 assert.doesNotMatch(s,/\$\('tabCustomers'\)\.onclick=\(\)=>run\(async\(\)=>\{await load\(\)/);
 assert.match(s,/\$\('tabCustomers'\)\.onclick=\(\)=>\{showView\('customers'\);if\(legacy\?\.open\)refreshLegacy/);
 assert.match(s,/legacy\?\.addEventListener\('toggle'/);
 assert.match(s,/crmFold\?\.addEventListener\('toggle'/);
});
test('防重複時間', ()=>{
 assert.equal(MEMBER_FRESH_MS,10000);
 assert.equal(LEGACY_FRESH_MS,60000);
});
test('讀取失敗原因用白話，不外露內部細節', ()=>{
 assert.equal(memberError(new TypeError('Failed to fetch')),'網路連線失敗，請確認網路後再試。');
 assert.equal(memberError({code:'42501',message:'permission denied for function admin_members'}),'這個帳號沒有讀取會員的權限，請重新登入管理員帳號。');
 assert.equal(memberError({code:'PGRST301',message:'JWT expired'}),'登入已過期，請重新登入。');
 assert.equal(memberError({code:'57014',message:'canceling statement due to statement timeout'}),'資料庫回應逾時，請稍後再試。');
 assert.equal(memberError({message:'a\n  b'}),'a b');
 assert.equal(memberError({message:'x'.repeat(200)}).length,80);
 assert.equal(memberError(null),'未知錯誤');
});
test('admin.html 與 cloud-admin.html 都有讀取中／失敗樣式', ()=>{
 for(const f of ['admin.html','cloud-admin.html'])assert.match(src(f),/\.member-status\.is-error\{/);
});
