import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {checkFields,checkReport,MESSAGES,MIN_PASSWORD} from '../form-errors.mjs';
import {validateSignup,MEMBER_ERRORS} from '../member-service.mjs';
import {createMembersHandler} from '../supabase/functions/members/worker.mjs';
const codes=e=>e.map(x=>x.name+':'+x.code);
test('passwords: at least 8 characters everywhere, with the clear message 密碼至少 8 個字元',async()=>{
 assert.equal(MIN_PASSWORD,8);assert.equal(MESSAGES.password_short[0],'密碼至少 8 個字元。');assert.equal(MEMBER_ERRORS.weak_password[0],'密碼至少 8 個字元。');
 const base={email:'a@test.invalid',line_id:'id',line_name:'n'};
 assert.throws(()=>validateSignup({...base,password:'1234567',password_confirm:'1234567'}),/密碼至少 8 個字元/);
 assert.equal(validateSignup({...base,password:'12345678',password_confirm:'12345678'}).password,'12345678','8 is enough');
 const handler=createMembersHandler({client:{auth:{getUser:async()=>({data:{user:{id:'u'}}}),admin:{mfa:{listFactors:async()=>({data:{factors:[]}})},updateUserById:async()=>({data:{}})}},rpc:async()=>({data:true})},origins:'https://shop.test'});
 const call=pw=>handler(new Request('https://x',{method:'POST',headers:{origin:'https://shop.test',authorization:'Bearer t.t.t'},body:JSON.stringify({action:'change_password',password:pw})}));
 assert.equal((await call('1234567')).status,400);assert.equal((await call('12345678')).status,200);
 const html=await readFile(new URL('../account.html',import.meta.url),'utf8');assert.ok(!html.includes('10 字元')&&!html.includes('minlength="10"'));assert.match(html,/密碼（至少 8 個字元）/);
});
test('註冊頁與結帳頁 LINE 名稱在前、LINE ID 在後，錯誤順序跟畫面一致',async()=>{const html=(await import('node:fs')).readFileSync(new URL('../account.html',import.meta.url),'utf8'),f=html.slice(html.indexOf('id="signUpForm"'));assert.ok(f.indexOf('name="line_name"')<f.indexOf('name="line_id"'));assert.deepEqual(codes(checkFields('signup',{email:'a@test.invalid',password:'12345678',password_confirm:'12345678',line_id:'x'.repeat(101),line_name:''})),['line_name:required','line_id:too_long']);for(const page of ['checkout.html','checkout-review.html']){const c=(await import('node:fs')).readFileSync(new URL('../'+page,import.meta.url),'utf8');assert.ok(c.indexOf('name="line_name"')<c.indexOf('name="line_id"'),page)}assert.deepEqual(codes(checkFields('order',{line_id:'x'.repeat(101),line_name:'',email:'c@test.invalid',accepted_terms:true},{method:'bank'})),['line_name:required','line_id:too_long'])});
test('field rules: sign-up, sign-in, change password and order list every problem field in screen order',()=>{
 assert.deepEqual(codes(checkFields('signup',{email:'bad',password:'short',password_confirm:'x',line_id:'',line_name:''})),['email:email','password:password_short','password_confirm:password_mismatch','line_name:required']);
 assert.deepEqual(codes(checkFields('signup',{email:'a@test.invalid',password:'12345678',password_confirm:'12345678',line_id:'x',line_name:'y'})),[]);
 assert.deepEqual(codes(checkFields('signin',{email:'',password:''},{captcha:false})),['email:required','password:required','captcha:captcha']);
 assert.deepEqual(codes(checkFields('change',{password:'1234567',password_confirm:'1234567'})),['password:password_short']);
 assert.deepEqual(codes(checkFields('order',{line_id:'',line_name:'n',email:'x@',accepted_terms:false},{method:'p8591'})),['email:email','p8591_member:p8591_member','accepted_terms:terms']);
 assert.deepEqual(codes(checkFields('order',{line_id:'a',line_name:'b',email:'c@test.invalid',accepted_terms:true},{method:'bank'})),[]);
 for(const [zh,en] of Object.values(MESSAGES))assert.ok(zh&&en,'every message has Chinese and English');
});
test('payment screenshots are resized to at most 1280 px',async()=>{
 const src=await readFile(new URL('../checkout.mjs',import.meta.url),'utf8');assert.match(src,/MAX_EDGE=1280\b/);assert.ok(!/MAX_EDGE=2000/.test(src));
});

// 付款回報（iPhone 實測 2026-12-02：金額 2、末五碼 2、1 張截圖，按送出沒反應）
const NOW=Date.parse('2026-12-02T09:30:00+08:00'),ORDER={method:'bank',total:120,createdAt:'2026-12-02T01:00:00Z',proofs:1,now:NOW};
const paid={paid_date:'2026-12-02',paid_hour:'09',paid_minute:'25'};
test('checkReport: Jacky case — last_five "2" is rejected with a reason; amount 2 vs total 120 is a mismatch to confirm',()=>{
 const r=checkReport({amount:'2',last_five:'2',...paid},ORDER);assert.deepEqual(codes(r.errors),['last_five:last_five']);
 const ok=checkReport({amount:'2',last_five:'12345',...paid},ORDER);assert.deepEqual(ok.errors,[]);assert.equal(ok.mismatch,true);
 assert.equal(checkReport({amount:'120',last_five:'12345',...paid},ORDER).mismatch,false)});
test('checkReport: amount must be a positive whole number',()=>{
 for(const a of ['','0','-5','2.5','abc','02'])assert.deepEqual(codes(checkReport({amount:a,last_five:'12345',...paid},ORDER).errors),['amount:amount'],a);
 assert.equal(checkReport({amount:'',last_five:'12345',...paid},ORDER).mismatch,false,'no mismatch notice while amount itself is wrong')});
test('checkReport: last five only required for bank transfer',()=>{
 assert.deepEqual(checkReport({amount:'120',...paid},{...ORDER,method:'linepay'}).errors,[]);
 for(const v of ['1234','123456','12a45',''])assert.deepEqual(codes(checkReport({amount:'120',last_five:v,...paid},ORDER).errors),['last_five:last_five'],v)});
test('checkReport: time, date and screenshot checks',()=>{
 const base={amount:'120',last_five:'12345'};
 assert.deepEqual(codes(checkReport({...base,paid_date:'2026-12-02',paid_hour:'12',paid_minute:'00'},ORDER).errors),['paid_date:report_time_future']);
 assert.deepEqual(codes(checkReport({...base,paid_date:'2026-12-01',paid_hour:'08',paid_minute:'00'},ORDER).errors),['paid_date:report_time_before_order']);
 assert.deepEqual(codes(checkReport(base,ORDER).errors),['paid_date:paid_date']);
 assert.deepEqual(codes(checkReport({...base,...paid},{...ORDER,proofs:0}).errors),['proof:proof_required']);
 for(const k of ['amount','last_five','paid_date','report_time_future','report_time_before_order','proof_required'])assert.equal(MESSAGES[k].length,2,k)});
test('checkout page has the status line right under the report button',async()=>{
 const html=await readFile(new URL('../checkout.html',import.meta.url),'utf8');
 assert.match(html,/id="report"[^>]*>[^<]*<\/button>\s*<p id="reportStatus"[^>]*role="alert"/)});
