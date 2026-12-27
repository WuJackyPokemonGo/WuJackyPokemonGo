// 客人停在結帳頁時，後台關掉他選的付款方式或改成限會員：送單被拒絕後要重讀設定，不能卡到重新整理。
// 實際操作見 scripts/checkout-terms-check.cjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import {page,settle} from './checkout-page-harness.mjs';

const radio=(p,v)=>p.made.findLast(e=>e.type==='radio'&&e.value===v),notice=p=>p.made.find(e=>e.className==='terms-notice'),creates=p=>p.server.calls.filter(c=>c.action==='create');
const refuse=async(error,config)=>{const p=await page({shop:true});p.server.create=error;p.server.config=config;await p.place();await settle();return p};

test('付款方式剛被關掉：換成現在的選項，不代選、不重送，勾選和資料留著；改選後用新的識別碼成立',async()=>{
 const p=await refuse('method_unavailable',{payment_methods:['linepay']}),f=p.$('orderForm');
 assert.equal(radio(p,'bank').disabled,true);assert.equal(radio(p,'linepay').disabled,false);assert.equal(radio(p,'bank').checked||radio(p,'linepay').checked,false);
 assert.match(notice(p).textContent,/目前不開放，請改選。這次沒有下單/);assert.equal(p.$('message').textContent,'');assert.equal(p.$('submit').disabled,true);
 assert.equal(f.accepted_terms.checked,true);assert.equal(f.line_name.value,'訪客');assert.equal(f.email.value,'g@example.test');assert.equal(creates(p).length,1);
 p.server.create='ok';radio(p,'linepay').onchange();assert.equal(notice(p).hidden,true);f.onsubmit({preventDefault(){}});await settle();p.$('emailOk').onclick();await settle();
 const [a,b]=creates(p);assert.equal(creates(p).length,2);assert.equal(b.payload.payment_method,'linepay');assert.notEqual(a.payload.request_id,b.payload.request_id);
});
test('讀不到設定，或讀到的還有這個付款方式：畫面不動，照原本的錯誤說明',async()=>{
 for(const config of ['down',{}]){const p=await refuse('method_unavailable',config);assert.match(p.$('message').textContent,/這個付款方式目前不開放自助下單/);assert.equal(radio(p,'bank').disabled,false);assert.equal(radio(p,'bank').checked,true);assert.equal(p.$('orderForm').accepted_terms.checked,true);assert.equal(p.$('submit').disabled,false)}
});
test('重讀時條款版本也換了：走換條款的流程，取消勾選並請改選',async()=>{
 const p=await refuse('method_unavailable',{payment_methods:['linepay'],terms_version:'t2',terms_zh:'新條款'});
 assert.equal(p.$('orderForm').accepted_terms.checked,false);assert.match(notice(p).textContent,/重新勾選同意/);assert.match(notice(p).textContent,/目前不開放，請改選/);
});
test('改成限會員：顯示登入入口，不能再送；讀不到設定就照原本的說明',async()=>{
 const p=await refuse('login_required',{allow_guest_checkout:false});assert.equal(p.$('signInNotice').hidden,false);assert.equal(p.$('submit').disabled,true);assert.match(p.$('message').textContent,/請先登入或註冊會員再下單/);assert.equal(creates(p).length,1);
 const q=await refuse('login_required','down');assert.match(q.$('message').textContent,/請先登入或註冊會員再下單/);assert.equal(q.$('submit').disabled,false);
});
test('暫停下單：畫面不動，重新開放後直接再送就成立',async()=>{
 const p=await refuse('closed',{});assert.match(p.$('message').textContent,/暫停自助下單/);assert.equal(radio(p,'bank').checked,true);assert.equal(p.$('submit').disabled,false);
});
