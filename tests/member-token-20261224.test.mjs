// 登入憑證更新：暫時連不上不登出；登入服務明確拒絕才登出；過期憑證永遠不會被拿去用。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemberService} from '../member-service.mjs';
const KEY='wj_member_session_v1';
const make=(reply,{expires=0}={})=>{const m=new Map([[KEY,JSON.stringify({access_token:'old',refresh_token:'r',expires_at:expires,user:{id:'u',email:'a@b.test'}})]]),calls=[];
 const storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 const s=createMemberService({storage,now:()=>1000,fetcher:async(url,o)=>{calls.push([url,o?.headers?.Authorization]);return reply(url,o)}});return {s,m,calls}};
const json=(status,body)=>async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status});
const fresh={access_token:'new',refresh_token:'r2',expires_in:3600,user:{id:'u',email:'a@b.test'}};
for(const [name,reply] of [['斷線',async()=>{throw TypeError('network')}],['逾時',async()=>{throw new DOMException('t','TimeoutError')}],['500',json(500,{msg:'x'})],['503 網頁',json(503,'<html>')],['429',json(429,{error_code:'over_request_rate_limit'})],['408',json(408,{msg:'x'})],['403 網頁（公共 Wi-Fi 攔截）',json(403,'<html>')],['200 但不是登入回應',json(200,{})]])
 test('暫時連不上：'+name+'，不登出，也不回傳過期憑證',async()=>{
  const {s,m,calls}=make(reply);await assert.rejects(s.token(),e=>e.code==='unavailable');
  assert.ok(s.session);assert.ok(m.has(KEY));await assert.rejects(s.profile(),e=>e.code==='unavailable');
  assert.ok(calls.every(([u,a])=>u.includes('/auth/v1/token')&&!a),'過期憑證被送出');
 });
for(const [name,reply] of [['400 refresh_token_not_found',json(400,{code:400,error_code:'refresh_token_not_found',msg:'x'})],['400 invalid_grant',json(400,{error:'invalid_grant'})],['401',json(401,{msg:'invalid'})],['403 停權',json(403,{error_code:'user_banned',msg:'x'})]])
 test('憑證無效：'+name+'，登出',async()=>{const {s,m}=make(reply);await assert.rejects(s.token(),e=>e.code==='session_expired');assert.equal(s.session,null);assert.ok(!m.has(KEY));assert.equal(await s.token(),null)});
test('斷線後恢復：同一個登入繼續用新憑證',async()=>{
 let up=false;const {s,m}=make(async()=>{if(!up)throw TypeError('network');return new Response(JSON.stringify(fresh))});
 await assert.rejects(s.token());up=true;assert.equal(await s.token(),'new');assert.equal(JSON.parse(m.get(KEY)).refresh_token,'r2');
});
test('同時要憑證只更新一次；沒過期不連線',async()=>{
 const a=make(json(200,fresh));assert.deepEqual(await Promise.all([a.s.token(),a.s.token(),a.s.token()]),['new','new','new']);assert.equal(a.calls.length,1);
 const b=make(async()=>{throw Error('不該連線')},{expires:2000});assert.equal(await b.s.token(),'old');
});
test('更新途中登出：不會又被登入回來',async()=>{
 let go;const {s,m}=make(async url=>{if(url.includes('logout'))return new Response('{}');await new Promise(r=>go=r);return new Response(JSON.stringify(fresh))});
 const t=s.token();await new Promise(r=>setImmediate(r));await s.signOut();go();await assert.rejects(t,e=>e.code==='session_expired');assert.equal(s.session,null);assert.ok(!m.has(KEY));
});
