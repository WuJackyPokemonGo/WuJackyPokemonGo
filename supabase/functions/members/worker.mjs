// Member password operations. Passwords live only in Supabase Auth: this function never logs,
// stores or returns a password, except the one-time temporary password shown to the owner.
import {originMatcher} from '../_shared/origins.mjs';
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export function temporaryPassword(random=crypto,length=14){
 // 56 symbols; reject bytes >= 224 (4*56) so every symbol is equally likely.
 let out='';while(out.length<length){for(const b of random.getRandomValues(new Uint8Array(32))){if(b<224&&out.length<length)out+=ALPHABET[b%56]}}return out;
}
// The token was already verified by auth.getUser; this only reads its aal claim.
export function tokenAal(token){try{const part=String(token).split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(atob(part+'='.repeat((4-part.length%4)%4))).aal||''}catch{return ''}}
export function createMembersHandler({client,origins,random=crypto}){
 const allowed=originMatcher(origins);
 const json=(body,status,origin)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'content-type,apikey,authorization','Access-Control-Allow-Methods':'POST,OPTIONS'}});
 return async request=>{
  const origin=request.headers.get('origin')||'';
  if(!allowed(origin))return new Response('Forbidden',{status:403});
  if(request.method==='OPTIONS')return json({},200,origin);
  if(request.method!=='POST')return json({error:'method_not_allowed'},405,origin);
  try{
   const text=await request.text();if(text.length>4096)return json({error:'request_too_large'},413,origin);
   const body=JSON.parse(text);
   const bearer=(request.headers.get('authorization')||'').match(/^Bearer\s+(\S+)$/i)?.[1]||'';
   const {data,error}=bearer?await client.auth.getUser(bearer):{data:null,error:true};
   const caller=data?.user?.id;if(error||!caller)return json({error:'session_expired'},401,origin);
   // 雙重驗證：已設定驗證碼（TOTP）的帳號，要用輸入過驗證碼的登入（aal2）才能重設、停權或改密碼。
   // 只有密碼的登入（aal1）會被擋，免得拿到管理員密碼的人繞過驗證碼從這裡操作會員。
   if(tokenAal(bearer)!=='aal2'){
    const factors=await client.auth.admin.mfa.listFactors({userId:caller});
    if(factors.error)return json({error:'unavailable'},503,origin);
    if((factors.data?.factors??[]).some(f=>f.factor_type==='totp'&&f.status==='verified'))return json({error:'mfa_required'},403,origin);
   }
   if(body.action==='reset_password'){
    const user=String(body.user_id||'');if(!/^[0-9a-f-]{36}$/i.test(user))return json({error:'invalid_request'},400,origin);
    // The database checks that the caller is a store admin and records the reset (not the password).
    const mark=await client.rpc('member_password_mark',{p_action:'reset',p_actor:caller,p_user:user});
    if(mark.error)return json({error:mark.error.code==='42501'?'forbidden':'not_found'},mark.error.code==='42501'?403:404,origin);
    const temporary=temporaryPassword(random);
    const set=await client.auth.admin.updateUserById(user,{password:temporary});
    if(set.error)return json({error:'password_update_failed'},502,origin);
    return json({temporary_password:temporary},200,origin);
   }
   // 停權／解除停權（Jacky 12/06）：資料庫先記錄（只有管理員能做、管理員不能被停權），再用 Auth 封鎖或解除登入。
   if(body.action==='suspend'||body.action==='unsuspend'){
    const user=String(body.user_id||'');if(!/^[0-9a-f-]{36}$/i.test(user))return json({error:'invalid_request'},400,origin);
    const reason=String(body.reason||'').trim().slice(0,200);
    const mark=await client.rpc('member_suspend_mark',{p_action:body.action,p_actor:caller,p_user:user,p_reason:reason||null});
    if(mark.error)return json({error:mark.error.code==='42501'?'forbidden':'not_found'},mark.error.code==='42501'?403:404,origin);
    const ban=await client.auth.admin.updateUserById(user,{ban_duration:body.action==='suspend'?'876000h':'none'});
    if(ban.error)return json({error:'ban_update_failed'},502,origin);
    return json({ok:true},200,origin);
   }
   // Minimum 8 characters (Jacky, 12/02), same as the account page.
   if(body.action==='change_password'){
    const password=String(body.password||'');if(password.length<8||password.length>72)return json({error:'weak_password'},400,origin);
    const set=await client.auth.admin.updateUserById(caller,{password});
    if(set.error)return json({error:'password_update_failed'},502,origin);
    const mark=await client.rpc('member_password_mark',{p_action:'changed',p_actor:caller,p_user:caller});
    if(mark.error)return json({error:'not_found'},404,origin);
    return json({ok:true},200,origin);
   }
   return json({error:'invalid_request'},400,origin);
  }catch{return json({error:'unavailable'},503,origin)}
 };
}
