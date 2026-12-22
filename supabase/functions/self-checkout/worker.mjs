// No secrets or buyer details are logged. Production entry injects server-only values.
import {originMatcher,hostnameMatcher} from '../_shared/origins.mjs';
const JSON_LIMIT=16384,MULTIPART_LIMIT=16*1024*1024,PROOF_LIMIT=5*1024*1024,PROOF_BUCKET='payment-proofs';
const ERRORS={PT503:['closed',503],PT404:['not_found',404],PT409:['price_changed',409],PT429:['rate_limited',429],'23505':['conflict',409],
 PT401:['login_required',401],PT403:['member_missing',403],PT428:['password_change_required',403],PT412:['terms_changed',409],PT422:['method_unavailable',400],
 PT431:['report_time_future',400],PT432:['report_time_before_order',400],PT433:['proof_required',400],
 PT423:['p8591_member',400],PT434:['p8591_no_report',400]};
// Real file type from the first bytes, never from the name or the declared type.
export function sniffImage(bytes){
 const b=bytes,at=(i,...v)=>v.every((x,k)=>b[i+k]===x),ascii=(i,s)=>[...s].every((c,k)=>b[i+k]===c.charCodeAt(0));
 if(b.length>=3&&at(0,0xff,0xd8,0xff))return {ext:'jpg',type:'image/jpeg'};
 if(b.length>=8&&at(0,0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a))return {ext:'png',type:'image/png'};
 if(b.length>=12&&ascii(0,'RIFF')&&ascii(8,'WEBP'))return {ext:'webp',type:'image/webp'};
 if(b.length>=12&&ascii(4,'ftyp')&&/^(heic|heix|hevc|heim|heis|mif1|msf1|avif)$/.test(String.fromCharCode(...b.slice(8,12))))return {heic:true};
 return null;
}
// Reads at most `limit` bytes, whatever Content-Length claims (covers chunked bodies too).
async function readLimited(request,limit){
 const reader=request.body?.getReader();if(!reader)return null;
 const chunks=[];let size=0;for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return false}chunks.push(value)}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return bytes;
}
export function createCheckoutHandler({client,origins,turnstileSecret,turnstileHostname,anonKey='',fetcher=fetch,newId=()=>crypto.randomUUID()}) {
 const allowed=originMatcher(origins),hostnameOk=hostnameMatcher(turnstileHostname??''),json=(body,status,origin)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'content-type,apikey,authorization','Access-Control-Allow-Methods':'POST,OPTIONS'}});
 const fail=(result,origin)=>{const code=result.error.code;const [error,status]=ERRORS[code]||['check_order',400];return json({error,...(code==='PT409'||code==='PT412'?{refresh:true}:{})},status,origin)};
 return async request=>{
  const origin=request.headers.get('origin')||'';
  if(!allowed(origin))return new Response('Forbidden',{status:403});
  if(request.method==='OPTIONS')return json({},200,origin);
  if(request.method!=='POST')return json({error:'method_not_allowed'},405,origin);
  try {
   const contentType=request.headers.get('content-type')||'',multipart=/^multipart\/form-data;/i.test(contentType),limit=multipart?MULTIPART_LIMIT:JSON_LIMIT;
   if(Number(request.headers.get('content-length')||0)>limit)return json({error:'request_too_large'},413,origin);
   const bytes=await readLimited(request,limit);if(bytes===null)return json({error:'invalid_request'},400,origin);if(bytes===false)return json({error:'request_too_large'},413,origin);
   let body,files=[];
   if(multipart){
    // Payment report with screenshots: a JSON "request" field plus 1-3 "proof" files.
    const form=await new Response(bytes,{headers:{'content-type':contentType}}).formData();
    body=JSON.parse(String(form.get('request')||'{}'));files=form.getAll('proof').filter(f=>typeof f==='object');
    if(body.action!=='report')return json({error:'invalid_request'},400,origin);
   }else body=JSON.parse(new TextDecoder().decode(bytes));
   if(!['config','create','lookup','report','cancel','my_orders'].includes(body.action))return json({error:'invalid_request'},400,origin);
   // A member session is verified with Supabase Auth here; the buyer can never name a member id.
   const bearer=(request.headers.get('authorization')||'').match(/^Bearer\s+(\S+)$/i)?.[1]||'';
   let member=null;
   if(bearer.split('.').length===3&&bearer!==anonKey){const {data,error}=await client.auth.getUser(bearer);if(error||!data?.user?.id)return json({error:'session_expired'},401,origin);member=data.user.id}
   // Callers can prepend anything to X-Forwarded-For; only the last entry, appended by the
   // platform proxy in front of the function, is trusted. No usable value: everyone shares one
   // bucket, so the global limit still applies. Confirm on the test project before launch.
   const ip=(request.headers.get('x-forwarded-for')||'').split(',').map(v=>v.trim()).filter(Boolean).pop()?.slice(0,64)||'unknown';
   const fingerprint=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip)))].map(v=>v.toString(16).padStart(2,'0')).join('');
   const rate=await client.rpc('self_checkout',{p_action:'throttle',p_payload:{fingerprint},p_secret:null});
   if(rate.error)return json({error:rate.error.code==='PT429'?'rate_limited':'unavailable'},rate.error.code==='PT429'?429:503,origin);
   if(body.action==='create'){
    if(!turnstileSecret||!turnstileHostname)return json({error:'unavailable'},503,origin);
    if(typeof body.captcha!=='string'||!body.captcha||body.captcha.length>2048)return json({error:'captcha_required'},400,origin);
    const verification=await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:turnstileSecret,response:body.captcha,idempotency_key:body.payload?.request_id||''}),signal:AbortSignal.timeout(10000)});
    if(!verification.ok)return json({error:'unavailable'},503,origin);
    const verdict=await verification.json();
    if(!verdict.success||!hostnameOk(verdict.hostname)||verdict.action!=='checkout')return json({error:'captcha_failed'},400,origin);
   }
   // The fingerprint is attached here, never taken from the buyer, for the unpaid-orders limit.
   const base=body.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?{...body.payload}:{};
   delete base.member_user_id;delete base.client_fingerprint;
   if(member)base.member_user_id=member;
   const payload=body.action==='create'?{...base,client_fingerprint:fingerprint}:base;
   const uploaded=[];
   if(body.action==='report'){
    // File paths are decided here; anything the buyer put in "proofs" is ignored.
    const report=payload.report&&typeof payload.report==='object'&&!Array.isArray(payload.report)?{...payload.report}:{};delete report.proofs;payload.report=report;
    if(files.length<1||files.length>3)return json({error:'proof_required'},400,origin);
    const checkedFiles=[];
    for(const f of files){
     if(f.size>PROOF_LIMIT)return json({error:'proof_too_large'},400,origin);
     const data=new Uint8Array(await f.arrayBuffer()),kind=sniffImage(data);
     if(kind?.heic)return json({error:'proof_heic'},400,origin);
     if(!kind)return json({error:'proof_invalid'},400,origin);
     checkedFiles.push({data,kind});
    }
    // Only the order's owner (lookup code or signed-in member) may upload: check before storing.
    const id=String(payload.id||'');if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return json({error:'invalid_request'},400,origin);
    const owner=await client.rpc('self_checkout',{p_action:'lookup',p_payload:member?{id,member_user_id:member}:{id},p_secret:body.secret??null});
    if(owner.error)return fail(owner,origin);
    for(const {data,kind} of checkedFiles){
     const path=id.toLowerCase()+'/'+newId()+'.'+kind.ext;
     const put=await client.storage.from(PROOF_BUCKET).upload(path,data,{contentType:kind.type,upsert:false});
     if(put.error){if(uploaded.length)await client.storage.from(PROOF_BUCKET).remove(uploaded);return json({error:'unavailable'},503,origin)}
     uploaded.push(path);
    }
    report.proofs=uploaded;
   }
   const result=await client.rpc('self_checkout',{p_action:body.action,p_payload:payload,p_secret:body.secret??null});
   if(result.error){if(uploaded.length)await client.storage.from(PROOF_BUCKET).remove(uploaded);return fail(result,origin)}
   // B-PAY-CLOCK：附上伺服器時間，結帳頁用來校正買家裝置時間（舊前端忽略這個欄位）。
   return json({data:result.data,server_time:new Date().toISOString()},200,origin);
  }catch{return json({error:'unavailable'},503,origin)}
 };
}
