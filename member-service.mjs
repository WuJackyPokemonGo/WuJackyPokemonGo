// Store members: Supabase Auth (email + password) over its REST API, plus the member's own
// customer_accounts row (row security limits it to the signed-in member). Passwords are sent to
// Supabase Auth only; they are never stored or logged here.
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
import {MIN_PASSWORD} from './form-errors.mjs';
export const MEMBERS_ENDPOINT=SUPABASE_URL+'/functions/v1/members';
const SESSION_KEY='wj_member_session_v1';
export const MEMBER_SESSION_KEY=SESSION_KEY;
export const MEMBER_ERRORS={
 invalid_credentials:['Email 或密碼不正確。','The email or password is incorrect.'],
 user_exists:['這個 Email 已經註冊過，請直接登入。','This email is already registered. Please sign in.'],
 weak_password:[`密碼至少 ${MIN_PASSWORD} 個字元。`,`Passwords need at least ${MIN_PASSWORD} characters.`],
 password_mismatch:['兩次輸入的密碼不一樣。','The two passwords do not match.'],
 required:['請填寫 Email、密碼與 LINE 名稱。','Please enter your email, password and LINE name.'],
 suspended:['這個帳號已停權，如有疑問請聯絡官方 LINE。','This account is suspended. Please contact official LINE if you have questions.'],
 email:['Email 格式不正確。','The email address is not valid.'],
 captcha:['請先完成驗證。','Please complete the verification first.'],
 session_expired:['登入已過期，請重新登入。','Your session has expired. Please sign in again.'],
 // 只是暫時連不上登入服務：沒有登出，之後會再試。
 unavailable:['暫時連不上登入服務，你沒有被登出。請檢查網路後重新整理。','We could not reach the sign-in service. You are still signed in; check your connection and reload.'],
 rate_limited:['操作太頻繁，請稍後再試。','Too many attempts. Please try again later.'],
 unknown:['暫時無法完成，請稍後再試。','Something went wrong. Please try again later.']
};
export class MemberError extends Error{constructor(code){super((MEMBER_ERRORS[code]||MEMBER_ERRORS.unknown)[0]);this.code=code}}
const EMAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function validateSignup(v){
 const t=k=>String(v[k]??'').trim();
 if(!t('email')||!String(v.password||'')||!t('line_name'))throw new MemberError('required');
 if(!EMAIL.test(t('email')))throw new MemberError('email');
 if(String(v.password).length<MIN_PASSWORD)throw new MemberError('weak_password');
 if(v.password!==v.password_confirm)throw new MemberError('password_mismatch');
 if(t('line_id').length>100||t('line_name').length>100||t('fb_name').length>100)throw new MemberError('required');
 return {email:t('email').toLowerCase(),password:String(v.password),line_id:t('line_id'),line_name:t('line_name'),fb_name:t('fb_name')};
}
export function createMemberService({storage,fetcher=fetch,now=()=>Date.now()}={}){
 let session=null,shared=true;// shared：登入有存進 localStorage，和其他分頁共用
 const stored=()=>JSON.parse(storage.getItem(SESSION_KEY)||'null');
 try{session=stored()}catch{session=null}
 let last=session?.user?.id;// 這一頁原本登入的帳號：登入失效後，同一個帳號在其他分頁重新登入就接著用
 const save=s=>{session=s;if(s)last=s.user?.id;try{s?storage.setItem(SESSION_KEY,JSON.stringify(s)):storage.removeItem(SESSION_KEY);shared=true}catch{shared=false}};
 // 其他分頁可能已更新憑證、登出或換了帳號。同帳號就接著用新的；已登出或換帳號，這一頁就算登出，不動別人的登入。
 function adopt(){if(!shared||!session)return;let now;try{now=stored()}catch{return}
  if(now?.user?.id===session.user?.id){if(now?.refresh_token!==session.refresh_token)session=now}else session=null}
 // 現在這個瀏覽器登入的，還是不是這一頁的人：換人或登出就不再用記憶體裡的舊憑證；同一個人重新登入就接著用。
 function check(){if(session)adopt();else if(last&&shared)try{const s=stored();if(s?.user?.id===last)session=s}catch{}return session?.user?.id??null}
 const headers=(token)=>({apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})});
 async function auth(path,body,method='POST',token){let r;try{r=await fetcher(SUPABASE_URL+'/auth/v1/'+path,{method,headers:headers(token),body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)})}catch{throw new MemberError('unknown')}
  const data=await r.json().catch(()=>({}));
  if(!r.ok){const m=JSON.stringify(data);throw new MemberError(r.status===429?'rate_limited':/banned/i.test(m)?'suspended':/already|exists|registered/i.test(m)?'user_exists':/invalid.*(credential|grant|login)/i.test(m)?'invalid_credentials':/password/i.test(m)?'weak_password':/captcha/i.test(m)?'captcha':'unknown')}
  return data}
 const keep=d=>{if(!d.access_token)throw new MemberError('unknown');save({access_token:d.access_token,refresh_token:d.refresh_token,expires_at:now()+((d.expires_in||3600)-60)*1000,user:{id:d.user?.id,email:d.user?.email}});return session};
 // 更新登入憑證。只有登入服務明確拒絕（4xx，且回應是登入服務自己的錯誤格式）才登出；
 // 斷線、逾時、5xx、太頻繁、看不懂的回應都保留登入，下次再試。過期的憑證一律不拿去用。
 let refreshing=null;
 async function renew(){adopt();if(!session)throw new MemberError('session_expired');if(now()<session.expires_at)return session.access_token;const used=session;let r,data;
  try{r=await fetcher(SUPABASE_URL+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:headers(),body:JSON.stringify({refresh_token:used.refresh_token}),signal:AbortSignal.timeout(20000)});data=await r.json()}catch{throw new MemberError('unavailable')}
  // 等待期間已登出或換成別的登入：不覆蓋，也不回傳舊的憑證。
  adopt();if(session!==used){if(session&&now()<session.expires_at)return session.access_token;throw new MemberError(session?'unavailable':'session_expired')}
  if(r.ok&&data?.access_token)return keep(data).access_token;
  if([400,401,403].includes(r.status)&&(data?.error_code||data?.error||data?.code||data?.msg)){save(null);throw new MemberError('session_expired')}
  throw new MemberError('unavailable')}
 // stale：伺服器剛拒絕的憑證（例如在其他分頁登出過）。先看其他分頁有沒有新的登入，沒有才向登入服務更新。
 async function token(stale){const had=session;check();if(had&&!session)throw new MemberError('session_expired');
  if(stale&&session?.access_token===stale){adopt();if(session?.access_token===stale)session={...session,expires_at:0}}
  if(!session)return null;if(now()<session.expires_at)return session.access_token;refreshing??=renew().finally(()=>{refreshing=null});return refreshing}
 // timeout（毫秒）只給讀取用；寫入不設時限，免得沒收到回應就重複送出。
 async function rest(path,method='GET',body,timeout){const tk=await token();if(!tk)throw new MemberError('session_expired');const r=await fetcher(SUPABASE_URL+'/rest/v1/'+path,{method,headers:{...headers(tk),Prefer:'return=representation'},body:body?JSON.stringify(body):undefined,...(timeout?{signal:AbortSignal.timeout(timeout)}:{})});if(r.status===401){adopt();if(session?.access_token===tk)save(null);throw new MemberError('session_expired')}if(!r.ok)throw new MemberError('unknown');return r.json()}
 return {
  get session(){return session},
  get storedUser(){try{return stored()?.user?.id??null}catch{return null}},
  check,
  token,
  async signUp(values,captcha){const v=validateSignup(values);if(!captcha)throw new MemberError('captcha');
   const d=await auth('signup',{email:v.email,password:v.password,data:{wj_member:'true',line_id:v.line_id,line_name:v.line_name,fb_name:v.fb_name},gotrue_meta_security:{captcha_token:captcha}});
   // Email confirmation is off for the store: signup returns a session straight away.
   return keep(d.access_token?d:await auth('token?grant_type=password',{email:v.email,password:v.password,gotrue_meta_security:{captcha_token:captcha}}))},
  async signIn(email,password,captcha){if(!captcha)throw new MemberError('captcha');return keep(await auth('token?grant_type=password',{email:String(email).trim().toLowerCase(),password:String(password),gotrue_meta_security:{captcha_token:captcha}}))},
  async signOut(){const tk=session?.access_token;save(null);last=null;if(tk)try{await auth('logout',null,'POST',tk)}catch{}},
  // Always filter by the signed-in user: a store admin's RLS can read every member row, and
  // rows[0] would then be someone else's details (seen 2026-12-04 when an admin signed in on the shop).
  async profile({timeout}={}){const id=session?.user?.id;if(!id)return null;const rows=await rest('customer_accounts?select=user_id,line_id,line_name,email,fb_name,must_change_password&user_id=eq.'+encodeURIComponent(id),'GET',undefined,timeout);return rows.find(r=>r.user_id===id)||null},
  // 購物餘額更早的紀錄；before 是目前最後一筆的 id。伺服器只給登入者自己的。
  async creditHistory(before){return rest('rpc/my_credit_entries','POST',{p_before:before},20000)},
  async updateProfile(p){const id=session?.user?.id;const rows=await rest('customer_accounts?user_id=eq.'+encodeURIComponent(id),'PATCH',{line_id:String(p.line_id??'').trim()||null,line_name:String(p.line_name).trim(),fb_name:String(p.fb_name||'').trim()||null});return rows[0]},
  async changePassword(password,confirm){if(String(password).length<MIN_PASSWORD)throw new MemberError('weak_password');if(password!==confirm)throw new MemberError('password_mismatch');
   const tk=await token();let r;try{r=await fetcher(MEMBERS_ENDPOINT,{method:'POST',headers:headers(tk),body:JSON.stringify({action:'change_password',password})})}catch{throw new MemberError('unknown')}
   if(!r.ok){const e=(await r.json().catch(()=>({}))).error;throw new MemberError(e==='weak_password'?'weak_password':e==='session_expired'?'session_expired':'unknown')}return true}
 };
}
