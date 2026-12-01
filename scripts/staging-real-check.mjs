// TEST PROJECT ONLY (wujacky-staging). Real Supabase checks: Auth sign-in, row-level security
// through the REST API, and payment-screenshot storage permissions. Never point this at production.
// Setup used on 2026-12-01 (then removed): three throwaway accounts created with SQL (member A,
// member B, an admin in admin_profiles), three orders made through private.self_checkout, and a
// screenshot record under A's bank order. Passwords come from a local file, one KEY=value per line
// (A, B, ADMIN), and are never printed. Usage: node scripts/staging-real-check.mjs <passwords-file>
import {readFileSync} from 'node:fs';
const U='https://qhebuuydevjgpjhqeoxm.supabase.co',K='sb_publishable_CS3GNkK33DqOdbbgR3Rw7g_GjAemFLV';
const pw=Object.fromEntries(readFileSync(process.argv[2],'utf8').trim().split('\n').map(l=>l.split('=')));
const mail={A:'wj-test-a@test.wujacky.invalid',B:'wj-test-b@test.wujacky.invalid',ADMIN:'wj-test-admin@test.wujacky.invalid'};
const proof='7e5700aa-0000-4000-8000-000000000001/7e57f00f-0000-4000-8000-000000000001.jpg';
const results=[];const check=(name,ok,detail='')=>{results.push([ok?'PASS':'FAIL',name]);console.log(ok?'PASS':'FAIL',name,ok?'':detail)};
const call=async(path,{token,method='GET',body}={})=>{const r=await fetch(U+path,{method,headers:{apikey:K,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});let j=null;try{j=await r.json()}catch{}return {status:r.status,body:j}};
const login=async who=>{const r=await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email:mail[who],password:pw[who]}});return r.body?.access_token};
const tok={};for(const w of ['A','B','ADMIN'])tok[w]=await login(w);
check('Real Auth: A, B and admin can sign in with email + password',!!(tok.A&&tok.B&&tok.ADMIN));
const bad=await call('/auth/v1/token?grant_type=password',{method:'POST',body:{email:mail.A,password:'wrong-password-123'}});check('Real Auth: wrong password is refused',bad.status===400,bad.status);
// customer_accounts: own row only
const ca=await call('/rest/v1/customer_accounts?select=email',{token:tok.A});check('RLS: member A reads only their own member row',ca.status===200&&ca.body.length===1&&ca.body[0].email===mail.A,JSON.stringify(ca.body));
const cb=await call('/rest/v1/customer_accounts?select=email,must_change_password',{token:tok.B});check('RLS: member B reads only their own member row',cb.status===200&&cb.body.length===1&&cb.body[0].email===mail.B,JSON.stringify(cb.body));
const canon=await call('/rest/v1/customer_accounts?select=email');check('RLS: signed-out visitor reads no member rows',canon.status===401||canon.status===403||(canon.status===200&&canon.body.length===0),canon.status+JSON.stringify(canon.body));
const upd=await call('/rest/v1/customer_accounts?user_id=eq.7e570001-0000-4000-8000-00000000000a',{token:tok.B,method:'PATCH',body:{line_name:'hacked'}});
const after=await call('/rest/v1/customer_accounts?select=line_name',{token:tok.A});check('RLS: B cannot change A\'s member row',after.body?.[0]?.line_name==='測試會員A',upd.status+JSON.stringify(after.body));
const flag=await call('/rest/v1/customer_accounts?user_id=eq.7e570001-0000-4000-8000-00000000000a',{token:tok.A,method:'PATCH',body:{must_change_password:true}});check('RLS: A cannot set the password flag on their own row',flag.status>=400,flag.status);
// orders and settings
for(const [who,t] of [['A',tok.A],['B',tok.B],['signed-out',null]]){
 const o=await call('/rest/v1/orders?select=id',{token:t}),s=await call('/rest/v1/app_settings?select=key',{token:t}),it=await call('/rest/v1/order_items?select=id',{token:t}),pr=await call('/rest/v1/products?select=id',{token:t});
 const empty=r=>r.status===401||r.status===403||(r.status===200&&Array.isArray(r.body)&&r.body.length===0);
 check(`RLS: ${who} reads no orders, order items, settings (incl. order details and bank data) or raw product rows`,empty(o)&&empty(s)&&empty(it)&&empty(pr),[o,s,it,pr].map(r=>r.status+':'+(r.body?.length??'')).join(' '));
}
const ao=await call('/rest/v1/orders?select=public_code',{token:tok.ADMIN});check('RLS: the admin reads all 3 test orders',ao.status===200&&ao.body.length===3,JSON.stringify(ao.body));
// RPCs
const rpc=(fn,args,t)=>call('/rest/v1/rpc/'+fn,{token:t,method:'POST',body:args});
const sc=await rpc('self_checkout',{p_action:'my_orders',p_payload:{member_user_id:'7e570001-0000-4000-8000-00000000000a'},p_secret:null},tok.B);check('B cannot call the checkout function directly (it is only for the Edge Function)',sc.status>=400,sc.status);
const am=await rpc('admin_checkout',{p_action:'list',p_payload:{}},tok.B);check('B cannot use the owner order list',am.status>=400,am.status);
const al=await rpc('admin_checkout',{p_action:'list',p_payload:{state:'awaiting_store'}},tok.ADMIN);check('Admin order list: the 8591 order waits for its listing, 372 to pay',al.status===200&&al.body.orders.length===1&&al.body.orders[0].p8591.payable===372,JSON.stringify(al.body?.counts));
const st=await rpc('store_admin_status',{},tok.ADMIN),stb=await rpc('store_admin_status',{},tok.B);check('Admin check: admin true, member false',st.body===true&&stb.body===false,JSON.stringify([st.body,stb.body]));
const cat=await rpc('storefront_catalog',{p_offset:0,p_limit:100});check('Public catalogue works signed out (3 fake products)',cat.status===200&&cat.body.length===3,cat.status);
// storage: payment screenshots
const list=async t=>call('/storage/v1/object/list/payment-proofs',{token:t,method:'POST',body:{prefix:'7e5700aa-0000-4000-8000-000000000001',limit:10}});
const sign=async t=>call('/storage/v1/object/sign/payment-proofs/'+proof,{token:t,method:'POST',body:{expiresIn:300}});
for(const [who,t] of [['member B',tok.B],['signed-out visitor',null],['member A (owner)',tok.A]]){
 const l=await list(t),sg=await sign(t);check(`Storage: ${who} cannot list or get a link to A's screenshot`,(l.status>=400||(Array.isArray(l.body)&&l.body.length===0))&&!sg.body?.signedURL,`list ${l.status} ${JSON.stringify(l.body)} sign ${sg.status} ${JSON.stringify(sg.body)}`);
 const d=await fetch(U+'/storage/v1/object/payment-proofs/'+proof,{headers:{apikey:K,...(t?{authorization:'Bearer '+t}:{})}});check(`Storage: ${who} cannot download A's screenshot directly`,d.status>=400,d.status);
}
const la=await list(tok.ADMIN),sa=await sign(tok.ADMIN);check('Storage: the admin can list it and get a 5-minute link',la.status===200&&la.body.length===1&&!!sa.body?.signedURL,`list ${la.status} ${JSON.stringify(la.body)} sign ${sa.status}`);
const pub=await fetch(U+'/storage/v1/object/public/payment-proofs/'+proof);check('Storage: the bucket is not public',pub.status>=400,pub.status);
console.log(`\n${results.filter(r=>r[0]==='PASS').length}/${results.length} passed`);
