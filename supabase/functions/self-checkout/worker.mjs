// No secrets or buyer details are logged. Production entry injects server-only values.
export function createCheckoutHandler({client,origins,turnstileSecret,turnstileHostname,anonKey='',fetcher=fetch}) {
 const allowed=new Set(origins),json=(body,status,origin)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'content-type,apikey,authorization','Access-Control-Allow-Methods':'POST,OPTIONS'}});
 return async request=>{
  const origin=request.headers.get('origin')||'';
  if(!allowed.has(origin))return new Response('Forbidden',{status:403});
  if(request.method==='OPTIONS')return json({},200,origin);
  if(request.method!=='POST')return json({error:'method_not_allowed'},405,origin);
  try {
   if(Number(request.headers.get('content-length')||0)>16384)return json({error:'request_too_large'},413,origin);
   // Stream limit also covers chunked requests and dishonest content-length headers.
   const reader=request.body?.getReader();if(!reader)return json({error:'invalid_request'},400,origin);
   const chunks=[];let size=0;for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384){await reader.cancel();return json({error:'request_too_large'},413,origin)}chunks.push(value)}
   const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
   const body=JSON.parse(new TextDecoder().decode(bytes));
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
    if(!verdict.success||verdict.hostname!==turnstileHostname||verdict.action!=='checkout')return json({error:'captcha_failed'},400,origin);
   }
   // The fingerprint is attached here, never taken from the buyer, for the unpaid-orders limit.
   const base=body.payload&&typeof body.payload==='object'&&!Array.isArray(body.payload)?{...body.payload}:{};
   delete base.member_user_id;delete base.client_fingerprint;
   if(member)base.member_user_id=member;
   const payload=body.action==='create'?{...base,client_fingerprint:fingerprint}:base;
   const result=await client.rpc('self_checkout',{p_action:body.action,p_payload:payload,p_secret:body.secret??null});
   if(result.error){
    const code=result.error.code;
    const map={PT503:['closed',503],PT404:['not_found',404],PT409:['price_changed',409],PT429:['rate_limited',429],'23505':['conflict',409],
     PT401:['login_required',401],PT403:['member_missing',403],PT428:['password_change_required',403],PT412:['terms_changed',409],PT422:['method_unavailable',400],PT431:['report_time_future',400],PT432:['report_time_before_order',400]};
    const [error,status]=map[code]||['check_order',400];
    return json({error,...(code==='PT409'||code==='PT412'?{refresh:true}:{})},status,origin);
   }
   return json({data:result.data},200,origin);
  }catch{return json({error:'unavailable'},503,origin)}
 };
}
