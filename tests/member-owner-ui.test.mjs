// 會員中心 P1：會員編號在後台的純資料處理（編號只來自 owner_members，Jacky 本人才拿得到）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {withOwnerInfo,isCustomer,isMemberNoQuery,memberNoMatches,memberDisplayName,copyLine,memberSummary} from '../member-roster.mjs';
const rows=[{user_id:'a',line_name:'Amy',paid_orders:2},{user_id:'t',line_name:'test 王',paid_orders:1},{user_id:'x',line_name:'幫手',is_admin:true},{user_id:'n',line_name:'新人'}];
const nums=[{user_id:'a',code:'M000001',kind:'customer'},{user_id:'t',code:null,kind:'test'},{user_id:'x',code:null,kind:'admin'}];
test('不是 Jacky 本人（numbers=null）：名單原封不動',()=>{assert.equal(withOwnerInfo(rows,null),rows)});
test('合併編號與分類；分類只看資料庫，不看名字',()=>{
 const m=withOwnerInfo(rows,nums);
 assert.deepEqual(m.map(r=>[r.user_id,r.member_code,r.kind]),[['a','M000001','customer'],['t',null,'test'],['x',null,'admin'],['n',null,'customer']]);
 assert.deepEqual(m.filter(isCustomer).map(r=>r.user_id),['a','n']);
 assert.ok(isCustomer({line_name:'testudo'}),'名字含 test 的正式會員照常算');
 assert.equal(memberSummary(m),'2 位會員・成交過 1 位・回購 1 位','測試帳號與管理員不計入人數與回購');
});
test('編號搜尋：要 M 開頭；純數字當一般搜尋（可能是 LINE ID）',()=>{
 for(const q of ['M1','m000001',' M000001 '])assert.ok(isMemberNoQuery(q),q);
 for(const q of ['1','000001','M','Mx1','M12345678','Amy'])assert.ok(!isMemberNoQuery(q),q);
 assert.ok(memberNoMatches('M000018','M18'));assert.ok(memberNoMatches('M000018','m000018'));
 assert.ok(!memberNoMatches('M000018','M180'));assert.ok(!memberNoMatches(null,'M1'));
});
test('複製文字：有備註名用備註名',()=>{
 assert.equal(copyLine('M000001',memberDisplayName({line_name:'小明',admin_nickname:'阿明'})),'M000001｜阿明');
 assert.equal(copyLine('M000002',memberDisplayName({line_name:'小華'})),'M000002｜小華');
 assert.equal(memberDisplayName({email:'e@x'}),'e@x');
});
test('前台、會員中心、結帳不引用會員編號或 owner_members',()=>{
 for(const f of ['storefront.mjs','checkout.mjs','checkout-service.mjs','account.mjs','member-service.mjs','customer-page.mjs'])
  assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/owner_members|member_code|member_no\b|withOwnerInfo/,f);
 for(const f of ['assets/storefront.bundle.js','assets/checkout.bundle.js','assets/account.bundle.js'])
  assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/owner_members|member_code/,f);
 assert.match(readFileSync(new URL('../assets/cloud-admin.bundle.js',import.meta.url),'utf8'),/owner_members/,'只在後台 bundle');
});

// 第九階段：A／T／M 三軌編號
test('A／T／M 編號搜尋：字首要相同，數字比對不看前導零',()=>{
 for(const q of ['A1','a000002','T2','t000001','M5'])assert.ok(isMemberNoQuery(q),q);
 for(const q of ['B1','X000001','Amy','Tom','Mia'])assert.ok(!isMemberNoQuery(q),q);
 assert.ok(memberNoMatches('A000002','a2'));assert.ok(memberNoMatches('T000001','T1'));
 assert.ok(!memberNoMatches('M000002','A2'),'M2 不是 A2');assert.ok(!memberNoMatches('T000001','M1'),'T1 不是 M1');
});
test('分類與管理權限分開：暫停權限的管理員（is_admin=false、kind=admin）不會變成正式客戶；舊號一併帶出',()=>{
 const m=withOwnerInfo([{user_id:'s',line_name:'前管理員',is_admin:false},{user_id:'c',line_name:'客人',is_admin:false}],
  [{user_id:'s',code:'A000002',kind:'admin',former:[]},{user_id:'c',code:'M000007',kind:'customer',former:['T000003']}]);
 assert.deepEqual(m.filter(isCustomer).map(r=>r.user_id),['c']);
 assert.deepEqual(m.find(r=>r.user_id==='c').former_codes,['T000003']);
 // 沒有分類資料（另一位管理員）：照舊用 is_admin 排除
 assert.ok(!isCustomer({is_admin:true}));assert.ok(isCustomer({is_admin:false}));
});
