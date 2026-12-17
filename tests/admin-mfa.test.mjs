// 後台雙重驗證（資安掃描 12/17）：登入第二步、設定流程、members Edge Function 擋 aal1、資料庫強制 aal2 的修補檔。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {createAdminService,totpCode} from '../cloud-admin-service.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
function fakeClient({factors=[],aal='aal1',admin=true}={}){
 const calls=[];let level=aal;
 const client={calls,auth:{
  signInWithPassword:async()=>({data:{},error:null}),
  getUser:async()=>({data:{user:{id:'u1',email:'owner@test.invalid'}},error:null}),
  mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:level,nextLevel:factors.some(f=>f.status==='verified')?'aal2':level},error:null}),
   listFactors:async()=>({data:{all:factors},error:null}),
   unenroll:async({factorId})=>{calls.push(['unenroll',factorId]);factors=factors.filter(f=>f.id!==factorId);return {data:{},error:null}},
   enroll:async o=>{calls.push(['enroll',o.factorType]);const f={id:'new',factor_type:'totp',status:'unverified'};factors=[...factors,f];return {data:{id:'new',totp:{qr_code:'data:image/svg+xml;utf-8,<svg/>',uri:'otpauth://totp/x?secret=ABC',secret:'ABC'}},error:null}},
   challengeAndVerify:async({factorId,code})=>{calls.push(['verify',factorId,code]);if(code!=='123456')return {data:null,error:{code:'mfa_verification_failed',message:'Invalid TOTP code entered'}};factors=factors.map(f=>f.id===factorId?{...f,status:'verified'}:f);level='aal2';return {data:{},error:null}}}},
  rpc:async()=>({data:admin&&level==='aal2'||admin&&!factors.some(f=>f.status==='verified'),error:null})};
 return client}
test('驗證碼只收 6 位數字（可含空白）',()=>{assert.equal(totpCode(' 123 456 '),'123456');for(const bad of ['12345','1234567','abcdef','',null])assert.throws(()=>totpCode(bad),/6 位數字/)});
test('沒設定驗證碼：密碼登入直接進後台（強制前照舊）',async()=>{const s=createAdminService(fakeClient());const user=await s.login('a@test.invalid','pw');assert.equal(user.id,'u1')});
test('已設定驗證碼：密碼登入後要求驗證碼；錯的碼被擋、對的碼才進後台',async()=>{
 const c=fakeClient({factors:[{id:'f1',factor_type:'totp',status:'verified'}]}),s=createAdminService(c);
 assert.deepEqual(await s.login('a@test.invalid','pw'),{needsCode:true});
 await assert.rejects(s.verifyCode('000000'),/不正確或已過期/);
 const user=await s.verifyCode('123 456');assert.equal(user.id,'u1');assert.deepEqual(c.calls.at(-1),['verify','f1','123456']);
 assert.equal((await s.mfaState()).needsCode,false);
});
test('設定流程：先清掉沒完成的舊設定，再產生 QR Code；輸入正確碼後開啟；已開啟不能重設',async()=>{
 const c=fakeClient({factors:[{id:'old',factor_type:'totp',status:'unverified'}]}),s=createAdminService(c);
 const e=await s.startTotp();assert.deepEqual(c.calls.slice(0,2),[['unenroll','old'],['enroll','totp']]);
 assert.ok(e.qr.startsWith('data:image/svg+xml'));assert.ok(e.uri.startsWith('otpauth://totp/'));
 await assert.rejects(s.finishTotp(e.factorId,'999999'),/不正確/);
 const st=await s.finishTotp(e.factorId,'123456');assert.equal(st.enrolled,true);
 await assert.rejects(s.startTotp(),/已經設定過/);
});
test('設定回傳不像 QR Code 或 otpauth 連結就不顯示',async()=>{
 const c=fakeClient();c.auth.mfa.enroll=async()=>({data:{id:'x',totp:{qr_code:'javascript:alert(1)',uri:'https://evil.test',secret:'S'}},error:null});
 await assert.rejects(createAdminService(c).startTotp(),/無法產生/);
});
test('後台畫面：雙重驗證的按鈕與表單都在，admin.html 與 cloud-admin.html 相同',async()=>{
 const html=await read('cloud-admin.html');assert.equal(html,await read('admin.html'));
 for(const id of ['mfaSetup','mfaForm','mfaCode','mfaCancel','mfaDialog','mfaStart','mfaEnroll','mfaQr','mfaLink','mfaSecret','mfaConfirmForm','mfaConfirmCode'])assert.equal(html.split(`id="${id}"`).length,2,id);
 assert.match(html,/autocomplete="one-time-code"/);
});
const jwt=claims=>['x',Buffer.from(JSON.stringify(claims)).toString('base64url'),'sig'].join('.');
test('members Edge Function：已設定驗證碼的帳號只用密碼登入（aal1）不能重設、停權或改密碼；aal2 可以',async()=>{
 const {createMembersHandler,tokenAal}=await import('../supabase/functions/members/worker.mjs');
 assert.equal(tokenAal(jwt({aal:'aal2'})),'aal2');assert.equal(tokenAal('garbage'),'');
 const origin='https://wujacky.com',ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',MEMBER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',calls=[];let factors=[{factor_type:'totp',status:'verified'}],listErr=null;
 const client={auth:{getUser:async()=>({data:{user:{id:ADMIN}},error:null}),admin:{mfa:{listFactors:async({userId})=>{calls.push(['list',userId]);return listErr?{data:null,error:listErr}:{data:{factors},error:null}}},updateUserById:async id=>{calls.push(['set',id]);return {error:null}}}},
  rpc:async(n,a)=>{calls.push(['rpc',a.p_action]);return {data:{ok:true}}}};
 const h=createMembersHandler({client,origins:[origin]});
 const send=(tok,body)=>h(new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body)}));
 for(const body of [{action:'reset_password',user_id:MEMBER},{action:'suspend',user_id:MEMBER},{action:'change_password',password:'a-new-long-password'}]){
  calls.length=0;const r=await send(jwt({aal:'aal1'}),body);assert.equal(r.status,403,body.action);assert.equal((await r.json()).error,'mfa_required');
  assert.deepEqual(calls,[['list',ADMIN]],'nothing changed for '+body.action);
 }
 calls.length=0;assert.equal((await send(jwt({aal:'aal2'}),{action:'suspend',user_id:MEMBER})).status,200);assert.ok(!calls.some(c=>c[0]==='list'),'aal2 skips the lookup');
 factors=[{factor_type:'totp',status:'unverified'}];assert.equal((await send(jwt({aal:'aal1'}),{action:'suspend',user_id:MEMBER})).status,200,'no finished factor yet: same as before');
 listErr={message:'down'};calls.length=0;assert.equal((await send(jwt({aal:'aal1'}),{action:'suspend',user_id:MEMBER})).status,503);assert.deepEqual(calls,[['list',ADMIN]]);
});
async function db(){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const d=new PGlite();await d.exec(fx.slice(a,b));await d.exec(await read('supabase/review/staging-base.sql'));
 await d.exec(`create or replace function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  create table if not exists auth.mfa_factors(id uuid primary key default gen_random_uuid(),user_id uuid not null,factor_type text not null,status text not null)`);
 return d}
const isAdmin=async(d,claims)=>{await d.exec(`select set_config('request.jwt.claim.sub','${claims.sub}',false),set_config('request.jwt.claims','${JSON.stringify(claims)}',false)`);return (await d.query('select private.is_store_admin() a')).rows[0].a};
test('強制修補檔：還有管理員沒設定驗證碼就報錯、什麼都不改',async()=>{
 const d=await db();const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';const before=(await d.query(`select pg_get_functiondef('private.is_store_admin()'::regprocedure) f`)).rows[0].f;
 await d.exec(`insert into auth.mfa_factors(user_id,factor_type,status) values('${ADMIN}','totp','unverified')`);
 await assert.rejects(d.exec(await read('supabase/review/admin-mfa-enforce.sql')),/must finish two-step verification/);
 assert.equal((await d.query(`select pg_get_functiondef('private.is_store_admin()'::regprocedure) f`)).rows[0].f,before);
 assert.equal(await isAdmin(d,{sub:ADMIN,aal:'aal1'}),true,'still the old rule');
});
test('強制修補檔：全部管理員設定好後，只有 aal2 是管理員；aal1 與非管理員都不是；可重跑',async()=>{
 const d=await db();const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 await d.exec(`insert into auth.mfa_factors(user_id,factor_type,status) values('${ADMIN}','totp','verified')`);
 const patch=await read('supabase/review/admin-mfa-enforce.sql');await d.exec(patch);await d.exec(patch);
 assert.equal(await isAdmin(d,{sub:ADMIN,aal:'aal2'}),true);
 assert.equal(await isAdmin(d,{sub:ADMIN,aal:'aal1'}),false);
 assert.equal(await isAdmin(d,{sub:ADMIN}),false);
 assert.equal(await isAdmin(d,{sub:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',aal:'aal2'}),false);
 const def=(await d.query(`select pg_get_functiondef('private.is_store_admin()'::regprocedure) f`)).rows[0].f;assert.match(def,/SECURITY DEFINER/);assert.match(def,/search_path TO ''/);
});
