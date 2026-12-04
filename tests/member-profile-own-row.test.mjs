import test from 'node:test';import assert from 'node:assert/strict';
import {createMemberService} from '../member-service.mjs';
const storage=id=>{const m=new Map([['wj_member_session_v1',JSON.stringify({access_token:'t',refresh_token:'r',expires_at:Date.now()+3600e3,user:{id}})]]);return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const rows=[{user_id:'someone-else',line_name:'Other'},{user_id:'me',line_name:'Me'}];
test('profile asks only for the signed-in member and never returns another row',async()=>{
 const urls=[];const fetcher=async u=>{urls.push(u);return new Response(JSON.stringify(rows),{status:200})};
 const p=await createMemberService({storage:storage('me'),fetcher}).profile();
 assert.equal(p.line_name,'Me');assert.match(urls[0],/user_id=eq\.me/);
});
test('a store admin without a member row gets no profile, even if RLS returns other members',async()=>{
 const fetcher=async()=>new Response(JSON.stringify([rows[0]]),{status:200});
 assert.equal(await createMemberService({storage:storage('admin'),fetcher}).profile(),null);
});
