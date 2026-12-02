import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {checkFields,MESSAGES,MIN_PASSWORD} from '../form-errors.mjs';
import {validateSignup,MEMBER_ERRORS} from '../member-service.mjs';
import {createMembersHandler} from '../supabase/functions/members/worker.mjs';
const codes=e=>e.map(x=>x.name+':'+x.code);
test('passwords: at least 8 characters everywhere, with the clear message 密碼至少 8 個字元',async()=>{
 assert.equal(MIN_PASSWORD,8);assert.equal(MESSAGES.password_short[0],'密碼至少 8 個字元。');assert.equal(MEMBER_ERRORS.weak_password[0],'密碼至少 8 個字元。');
 const base={email:'a@test.invalid',line_id:'id',line_name:'n'};
 assert.throws(()=>validateSignup({...base,password:'1234567',password_confirm:'1234567'}),/密碼至少 8 個字元/);
 assert.equal(validateSignup({...base,password:'12345678',password_confirm:'12345678'}).password,'12345678','8 is enough');
 const handler=createMembersHandler({client:{auth:{getUser:async()=>({data:{user:{id:'u'}}}),admin:{updateUserById:async()=>({data:{}})}},rpc:async()=>({data:true})},origins:'https://shop.test'});
 const call=pw=>handler(new Request('https://x',{method:'POST',headers:{origin:'https://shop.test',authorization:'Bearer t.t.t'},body:JSON.stringify({action:'change_password',password:pw})}));
 assert.equal((await call('1234567')).status,400);assert.equal((await call('12345678')).status,200);
 const html=await readFile(new URL('../account.html',import.meta.url),'utf8');assert.ok(!html.includes('10 字元')&&!html.includes('minlength="10"'));assert.match(html,/密碼（至少 8 個字元）/);
});
test('field rules: sign-up, sign-in, change password and order list every problem field in screen order',()=>{
 assert.deepEqual(codes(checkFields('signup',{email:'bad',password:'short',password_confirm:'x',line_id:'',line_name:''})),['email:email','password:password_short','password_confirm:password_mismatch','line_id:required','line_name:required']);
 assert.deepEqual(codes(checkFields('signup',{email:'a@test.invalid',password:'12345678',password_confirm:'12345678',line_id:'x',line_name:'y'})),[]);
 assert.deepEqual(codes(checkFields('signin',{email:'',password:''},{captcha:false})),['email:required','password:required','captcha:captcha']);
 assert.deepEqual(codes(checkFields('change',{password:'1234567',password_confirm:'1234567'})),['password:password_short']);
 assert.deepEqual(codes(checkFields('order',{line_id:'',line_name:'n',email:'x@',accepted_terms:false},{method:'p8591'})),['line_id:required','email:email','p8591_member:p8591_member','accepted_terms:terms']);
 assert.deepEqual(codes(checkFields('order',{line_id:'a',line_name:'b',email:'c@test.invalid',accepted_terms:true},{method:'bank'})),[]);
 for(const [zh,en] of Object.values(MESSAGES))assert.ok(zh&&en,'every message has Chinese and English');
});
test('payment screenshots are resized to at most 1280 px',async()=>{
 const src=await readFile(new URL('../checkout.mjs',import.meta.url),'utf8');assert.match(src,/MAX_EDGE=1280\b/);assert.ok(!/MAX_EDGE=2000/.test(src));
});
