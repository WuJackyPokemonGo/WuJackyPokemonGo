import test from 'node:test';import assert from 'node:assert/strict';
import {createCheckoutService,checkoutPayload,parseLookupCode,newLookupSecret} from '../checkout-service.mjs';
import {createCheckoutHandler} from '../supabase/functions/self-checkout/worker.mjs';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const id='11111111-1111-4111-8111-111111111111',secret='a'.repeat(64),payload={request_id:id,items:[]};
test('checkout private lookup secrets are random 256-bit and never accept malformed codes',()=>{const a=newLookupSecret(),b=newLookupSecret();assert.match(a,/^[a-f0-9]{64}$/);assert.notEqual(a,b);assert.deepEqual(parseLookupCode(id+'.'+secret),{id,secret});assert.throws(()=>parseLookupCode('123'));assert.throws(()=>parseLookupCode(id+'.'+secret+'.extra'))});
test('uncertain create persists before network and retry after reload keeps the same key, payload and secret',async()=>{const session=memory(),local=memory();let first;let service=createCheckoutService({session,local,fetcher:async(u,o)=>{first=JSON.parse(o.body);throw Error('network')}});await assert.rejects(service.create(payload,'captcha'));assert.equal(service.pending.payload.request_id,id);assert.ok(session.getItem('wj_checkout_code_v1'),'code kept for this tab only');assert.equal(local.getItem('wj_checkout_last_code_v1'),null,'never in localStorage');service=createCheckoutService({session,local,fetcher:async(u,o)=>{const second=JSON.parse(o.body);assert.deepEqual(second.payload,first.payload);assert.equal(second.secret,first.secret);return Response.json({data:{id,code:'TEST',status:'pending_review',payment_method:'bank',payment_reported:false,total:80,received:0}})}});await service.create({request_id:'different'},'freshCaptcha');assert.equal(service.pending,null)});
test('definite price rejection clears pending; unavailable result keeps it for safe retry',async()=>{for(const code of ['price_changed','closed','unavailable']){const service=createCheckoutService({session:memory(),local:memory(),fetcher:async()=>Response.json({error:code},{status:code==='unavailable'?503:409})});await assert.rejects(service.create(payload,'captcha'));assert.equal(!!service.pending,code==='unavailable')}});
test('checkout form rejects unavailable/inquiry/unknown-stock items and requires consent',()=>{const v={line_id:'lineID',line_name:'Test',email:'t@example.com',payment_method:'bank',accepted_terms:true},p={id,price:80,stock_quantity:1,status:'available'},cart=[{id,qty:1}],cfg={terms_version:'v1',payment_methods:['bank']};assert.equal(checkoutPayload(v,cart,[p],cfg,id).items[0].expected_price,80);assert.throws(()=>checkoutPayload({...v,accepted_terms:false},cart,[p],cfg,id));for(const change of [{price:null},{stock_quantity:null},{status:'inquiry_only'},{status:'sold_out'},{stock_quantity:0}])assert.throws(()=>checkoutPayload(v,cart,[{...p,...change}],cfg,id));assert.equal(checkoutPayload({...v,line_id:''},cart,[p],cfg,id).line_id,'','LINE ID is optional');for(const bad of [{line_id:'x'.repeat(101)},{line_name:''},{email:''},{email:'no-at-sign'},{payment_method:'paypal'},{payment_method:'cardless'}])assert.throws(()=>checkoutPayload({...v,...bad},cart,[p],cfg,id),String(Object.values(bad)))});
const origin='https://wujackypokemongo.github.io',request=b=>new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(b)});
test('gateway denies origins, large bodies, CAPTCHA bypass, wrong hostname and action',async()=>{let calls=0;const client={rpc:async()=>{calls++;return {data:true}}},base={client,origins:[origin],turnstileSecret:'server-only',turnstileHostname:'wujackypokemongo.github.io'};const handler=createCheckoutHandler(base);assert.equal((await handler(new Request('https://edge.test',{method:'POST',headers:{origin:'https://bad.test'},body:'{}'}))).status,403);assert.equal(calls,0);assert.equal((await handler(request({action:'create',payload,captcha:''}))).status,400);assert.equal((await handler(request({action:'lookup',payload:{x:'a'.repeat(17000)}}))).status,413);for(const verdict of [{success:false},{success:true,hostname:'bad.test',action:'checkout'},{success:true,hostname:'wujackypokemongo.github.io',action:'other'}]){const h=createCheckoutHandler({...base,fetcher:async()=>Response.json(verdict)});const r=await h(request({action:'create',payload,captcha:'valid-token'}));assert.equal(r.status,400);assert.equal((await r.json()).error,'captcha_failed')}});
test('gateway verifies CAPTCHA then invokes only the selected server RPC; output is no-store',async()=>{const calls=[];const handler=createCheckoutHandler({client:{rpc:async(name,args)=>{calls.push(args);return {data:args.p_action==='throttle'?true:{id}}}},origins:[origin],turnstileSecret:'secret',turnstileHostname:'wujackypokemongo.github.io',fetcher:async(u,o)=>{assert.equal(o.body.get('idempotency_key'),id);return Response.json({success:true,hostname:'wujackypokemongo.github.io',action:'checkout'})}});const result=await handler(request({action:'create',payload,secret,captcha:'token'}));assert.equal(result.status,200);assert.equal(result.headers.get('cache-control'),'no-store');assert.equal(calls[1].p_secret,secret);assert.equal(calls[1].p_action,'create');assert.equal(result.headers.get('access-control-allow-origin'),origin)});

test('old localStorage lookup code is removed when the checkout service starts',()=>{const local=memory();local.setItem('wj_checkout_last_code_v1',id+'.'+secret);createCheckoutService({session:memory(),local});assert.equal(local.getItem('wj_checkout_last_code_v1'),null)});
test('gateway trusts only the last X-Forwarded-For entry and attaches the fingerprint itself',async()=>{const seen=[];const handler=createCheckoutHandler({client:{rpc:async(name,args)=>{seen.push(args);return {data:{}}}},origins:[origin],turnstileSecret:'s',turnstileHostname:'h'});
 const send=(xff,body)=>handler(new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json','x-forwarded-for':xff},body:JSON.stringify(body)}));
 await send('1.1.1.1, 9.9.9.9',{action:'lookup',payload:{id},secret});await send('2.2.2.2, 9.9.9.9',{action:'lookup',payload:{id},secret});
 assert.equal(seen[0].p_payload.fingerprint,seen[2].p_payload.fingerprint,'forged prefixes do not change the bucket');
 const create=createCheckoutHandler({client:{rpc:async(name,args)=>{seen.push(args);return {data:{}}}},origins:[origin],turnstileSecret:'s',turnstileHostname:'h',fetcher:async()=>Response.json({success:true,hostname:'h',action:'checkout'})});
 seen.length=0;await create(new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json','x-forwarded-for':'9.9.9.9'},body:JSON.stringify({action:'create',payload:{request_id:id,client_fingerprint:'forged'},secret,captcha:'t'})}));
 assert.match(seen[1].p_payload.client_fingerprint,/^[a-f0-9]{64}$/);assert.notEqual(seen[1].p_payload.client_fingerprint,'forged')});
test('gateway maps new database errors to clear codes',async()=>{for(const [code,error,status] of [['PT401','login_required',401],['PT412','terms_changed',409],['PT422','method_unavailable',400],['PT431','report_time_future',400],['PT432','report_time_before_order',400]]){const h=createCheckoutHandler({client:{rpc:async(n,a)=>a.p_action==='throttle'?{data:true}:{error:{code}}},origins:[origin],turnstileSecret:'s',turnstileHostname:'h'});const r=await h(request({action:'lookup',payload:{id},secret}));assert.equal(r.status,status,code);assert.equal((await r.json()).error,error)}});
test('checkout-review.html is the checkout page plus the preview flag only',async()=>{const {readFile}=await import('node:fs/promises');const a=await readFile(new URL('../checkout.html',import.meta.url),'utf8'),b=await readFile(new URL('../checkout-review.html',import.meta.url),'utf8');assert.equal(b,a.replace('<title>Wu Jacky｜自助結帳</title>','<title>Wu Jacky｜自助結帳流程預覽</title>').replace('<body>','<body data-preview="true">'))});

test('gateway: member id comes only from a verified session; forged ids are dropped; bad sessions get 401',async()=>{
 const seen=[];const uid='99999999-9999-4999-8999-999999999999';
 const client={rpc:async(n,a)=>{seen.push(a);return {data:a.p_action==='throttle'?true:{}}},auth:{getUser:async t=>t==='aaa.bbb.ccc'?{data:{user:{id:uid}},error:null}:{data:null,error:{message:'bad'}}}};
 const h=createCheckoutHandler({client,origins:[origin],turnstileSecret:'s',turnstileHostname:'h'});
 const send=(headers,body)=>h(new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)}));
 await send({},{action:'my_orders',payload:{member_user_id:uid}});assert.equal(seen.at(-1).p_payload.member_user_id,undefined,'forged id dropped');
 await send({authorization:'Bearer aaa.bbb.ccc'},{action:'my_orders',payload:{member_user_id:'11111111-1111-4111-8111-111111111111'}});assert.equal(seen.at(-1).p_payload.member_user_id,uid,'verified id used');
 const bad=await send({authorization:'Bearer xxx.yyy.zzz'},{action:'my_orders',payload:{}});assert.equal(bad.status,401);assert.equal((await bad.json()).error,'session_expired');
});
test('members function: only a verified admin gets a temporary password; it is random, shown once and never logged',async()=>{
 const {createMembersHandler,temporaryPassword}=await import('../supabase/functions/members/worker.mjs');
 const a=temporaryPassword(),b=temporaryPassword();assert.equal(a.length,14);assert.notEqual(a,b);assert.match(a,/^[A-HJ-NP-Za-km-np-z2-9]+$/,'no look-alike characters');
 const logs=[];const orig={log:console.log,error:console.error,warn:console.warn,info:console.info};for(const k of Object.keys(orig))console[k]=(...x)=>logs.push(x.join(' '));
 try{
  const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',MEMBER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',calls=[];
  const client={auth:{getUser:async t=>({data:{user:{id:t==='admin.tok.en'?ADMIN:MEMBER}},error:null}),admin:{mfa:{listFactors:async()=>({data:{factors:[]},error:null})},updateUserById:async(id,attrs)=>{calls.push(['set',id,attrs.password]);return {error:null}}}},
   rpc:async(n,args)=>{calls.push(['rpc',args.p_action,args.p_actor,args.p_user]);return args.p_actor===ADMIN||args.p_action==='changed'?{data:{ok:true}}:{error:{code:'42501'}}}};
  const h=createMembersHandler({client,origins:[origin]});
  const send=(tok,body)=>h(new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body)}));
  const denied=await send('member.tok.en',{action:'reset_password',user_id:MEMBER});assert.equal(denied.status,403);assert.equal(calls.filter(c=>c[0]==='set').length,0,'no password set for a non-admin');
  const ok=await send('admin.tok.en',{action:'reset_password',user_id:MEMBER});assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'no-store');
  const temp=(await ok.json()).temporary_password;assert.equal(calls.at(-1)[2],temp);assert.deepEqual(calls.at(-2),['rpc','reset',ADMIN,MEMBER],'flag set before the password');
  assert.equal((await send('member.tok.en',{action:'change_password',password:'short'})).status,400);
  assert.equal((await send('member.tok.en',{action:'change_password',password:'a-new-long-password'})).status,200);assert.deepEqual(calls.at(-1),['rpc','changed',MEMBER,MEMBER]);
  // 停權：非管理員被擋、不封鎖；管理員停權＝先記錄再封鎖，解除＝ban_duration none
  calls.length=0;client.auth.admin.updateUserById=async(id,attrs)=>{calls.push(['ban',id,attrs.ban_duration]);return {error:null}};
  assert.equal((await send('member.tok.en',{action:'suspend',user_id:MEMBER})).status,403);assert.equal(calls.filter(c=>c[0]==='ban').length,0);
  calls.length=0;assert.equal((await send('admin.tok.en',{action:'suspend',user_id:MEMBER,reason:'舊明細'})).status,200);assert.deepEqual(calls,[['rpc','suspend',ADMIN,MEMBER],['ban',MEMBER,'876000h']]);
  calls.length=0;assert.equal((await send('admin.tok.en',{action:'unsuspend',user_id:MEMBER})).status,200);assert.deepEqual(calls,[['rpc','unsuspend',ADMIN,MEMBER],['ban',MEMBER,'none']]);
  assert.equal(logs.join('\n').includes(temp),false);assert.equal(logs.join('\n').includes('a-new-long-password'),false);
 }finally{Object.assign(console,orig)}
});

const JPG=new Uint8Array([0xff,0xd8,0xff,0xe0,0,16,74,70,73,70]),PNG=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,13]);
const WEBP=new Uint8Array([...'RIFF'].map(c=>c.charCodeAt(0)).concat([0,0,0,0],[...'WEBPVP8 '].map(c=>c.charCodeAt(0))));
const HEIC=new Uint8Array([0,0,0,24,...[...'ftypheic'].map(c=>c.charCodeAt(0)),0,0,0,0]),PDF=new TextEncoder().encode('%PDF-1.7\n'),EXE=new TextEncoder().encode('MZ\x90\x00 fake exe');
test('screenshot type comes from the file bytes: JPEG, PNG and WebP only; HEIC is recognised for a helpful message',async()=>{
 const {sniffImage}=await import('../supabase/functions/self-checkout/worker.mjs');
 assert.equal(sniffImage(JPG).ext,'jpg');assert.equal(sniffImage(PNG).ext,'png');assert.equal(sniffImage(WEBP).ext,'webp');
 assert.equal(sniffImage(HEIC).heic,true);assert.equal(sniffImage(PDF),null);assert.equal(sniffImage(EXE),null);
});
test('gateway stores screenshots only for the order owner, with server-chosen paths, and cleans up on failure',async()=>{
 const oid='12345678-1234-4234-8234-123456789abc';const stored=new Map(),removed=[];let rpcs=[];let lookupOk=true,reportOk=true;
 const client={auth:{getUser:async()=>({data:null,error:{}})},
  storage:{from:b=>({upload:async(p,d,o)=>{assert.equal(b,'payment-proofs');stored.set(p,o.contentType);return {error:null}},remove:async ps=>{removed.push(...ps);for(const p of ps)stored.delete(p);return {error:null}}})},
  rpc:async(n,a)=>{rpcs.push(a);if(a.p_action==='throttle')return {data:true};if(a.p_action==='lookup')return lookupOk?{data:{id:oid}}:{error:{code:'PT404'}};return reportOk?{data:{id:oid,payment_reported:true}}:{error:{code:'PT431'}}}};
 let n=0;const h=createCheckoutHandler({client,origins:[origin],turnstileSecret:'s',turnstileHostname:'h',newId:()=>'00000000-0000-4000-8000-00000000000'+(++n)});
 const send=(files,report={amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:['evil/../x.jpg']})=>{const f=new FormData();f.set('request',JSON.stringify({action:'report',payload:{id:oid,report},secret:'a'.repeat(64)}));for(const [d,name] of files)f.append('proof',new Blob([d]),name);return h(new Request('https://edge.test',{method:'POST',headers:{origin},body:f}))};
 const err=async r=>[r.status,(await r.json()).error];
 assert.deepEqual(await err(await send([])),[400,'proof_required']);
 assert.deepEqual(await err(await send([[JPG,'a.jpg'],[JPG,'b.jpg'],[JPG,'c.jpg'],[JPG,'d.jpg']])),[400,'proof_required']);
 assert.deepEqual(await err(await send([[PDF,'x.png']])),[400,'proof_invalid'],'PDF renamed to .png');
 assert.deepEqual(await err(await send([[EXE,'x.png']])),[400,'proof_invalid'],'.exe renamed to .png');
 assert.deepEqual(await err(await send([[HEIC,'x.heic']])),[400,'proof_heic']);
 const big=new Uint8Array(6*1024*1024);big.set(JPG);assert.deepEqual(await err(await send([[big,'big.jpg']])),[400,'proof_too_large']);
 assert.equal(stored.size,0,'nothing stored for rejected files');
 lookupOk=false;assert.deepEqual(await err(await send([[JPG,'a.jpg']])),[404,'not_found']);assert.equal(stored.size,0,'nothing stored for a non-owner');lookupOk=true;
 rpcs=[];const ok=await send([[JPG,'a.jpg'],[PNG,'b.png']]);assert.equal(ok.status,200);
 const sent=rpcs.at(-1).p_payload.report.proofs;assert.deepEqual(sent,[oid+'/00000000-0000-4000-8000-000000000001.jpg',oid+'/00000000-0000-4000-8000-000000000002.png'],'server paths, buyer-supplied path ignored');
 assert.equal(stored.get(sent[1]),'image/png');
 reportOk=false;const bad=await send([[WEBP,'c.webp']]);assert.equal(bad.status,400);assert.ok(removed.some(p=>p.endsWith('.webp')),'uploaded file removed when the report is refused');
 const plain=await h(new Request('https://edge.test',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'report',payload:{id:oid,report:{amount:80}},secret:'a'.repeat(64)})}));
 assert.deepEqual(await err(plain),[400,'proof_required'],'a report without the upload form is refused');
});
test('Discord texts for self-checkout events show the WJ code and no private data',async()=>{
 const {discordText}=await import('../supabase/functions/store-maintenance/worker.mjs');
 const a=discordText({type:'checkout_order',code:'WJ-1201-AB2C',amount:240,method:'bank',units:2,line_name:'會員甲',at:'2026/12/01 09:16'});
 assert.match(a,/WJ-1201-AB2C/);assert.match(a,/NT\$ 240/);assert.match(a,/轉帳／匯款/);assert.match(a,/2 件/);assert.match(a,/請到後台查看/);
 const b=discordText({type:'checkout_payment_report',code:'WJ-1201-AB2C',amount:200,total:240,method:'linepay',units:1,line_name:'x',at:'2026/12/01 09:30'});
 assert.match(b,/回報金額 NT\$ 200（訂單 NT\$ 240）/);assert.match(b,/LINE Pay（朋友代收）/);
 const c=discordText({type:'checkout_order',code:'WJ-1201-ZZ88',amount:80,method:'p8591',p8591_member:'1234567',units:1,line_name:'x',at:'2026/12/01 10:00'});assert.match(c,/8591 台灣區/,'old notifications without a region = Taiwan');
 assert.match(discordText({type:'checkout_order',code:'WJ-1201-ZZ88',amount:80,method:'p8591',p8591_region:'hk',p8591_member:'1',units:1,line_name:'x',at:'2026/12/01 10:00'}),/8591 香港區/);assert.match(c,/8591 會員編號 No\. 1234567/);
 const f=discordText({type:'checkout_order',code:'WJ-1201-ZZ88',amount:350,method:'p8591',p8591_member:'1234567',p8591_subtotal:350,p8591_fee:22,p8591_payable:372,units:1,line_name:'x',at:'2026/12/01 10:00'});assert.match(f,/商品小計 NT\$ 350｜8591 手續費 NT\$ 22｜8591 應付金額 NT\$ 372（開賣場請用此金額）/);
 assert.doesNotMatch(discordText({type:'checkout_order',code:'X',method:'p8591',p8591_member:'12\n@everyone'}),/@everyone|No\./,'only digits are printed');
 assert.equal(discordText({type:'checkout_8591_waiting',code:'WJ-1201-ZZ88',line_name:'買家八',hours:13}),'Wu Jacky 8591 待開賣場提醒 WJ-1201-ZZ88\n買家八｜已等候 13 小時\n請到後台開立專屬賣場（未開不會自動取消）。');
});
test('screenshot file names are random UUIDs by default, never the buyer\'s file name',async()=>{
 const oid='12345678-1234-4234-8234-123456789abc',paths=[];
 const client={auth:{getUser:async()=>({data:null,error:{}})},storage:{from:()=>({upload:async p=>{paths.push(p);return {error:null}},remove:async()=>({error:null})})},
  rpc:async(n,a)=>a.p_action==='throttle'?{data:true}:{data:{id:oid}}};
 const h=createCheckoutHandler({client,origins:[origin],turnstileSecret:'s',turnstileHostname:'h'});
 for(let i=0;i<2;i++){const f=new FormData();f.set('request',JSON.stringify({action:'report',payload:{id:oid,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}},secret:'a'.repeat(64)}));f.append('proof',new Blob([JPG]),'my-bank-0000012345.jpg');assert.equal((await h(new Request('https://edge.test',{method:'POST',headers:{origin},body:f}))).status,200)}
 assert.equal(paths.length,2);assert.notEqual(paths[0],paths[1],'a new name every upload');
 for(const p of paths){assert.match(p,new RegExp('^'+oid+'/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.jpg$'));assert.doesNotMatch(p,/bank|0000012345/)}
});

test('8591 member number: digits only; sent only with 8591; LINE Pay and 8591 texts in both languages',async()=>{
 const {P8591_PLACED,linepayNotice,p8591Status,p8591LineMessage,CHECKOUT_ERRORS}=await import('../checkout-service.mjs');
 const v={line_id:'lineID',line_name:'Test',email:'t@example.com',payment_method:'p8591',accepted_terms:true},p={id,price:80,stock_quantity:1,status:'available'},cart=[{id,qty:1}],cfg={terms_version:'v1',payment_methods:['p8591','bank']};
 for(const bad of ['','No.123','12a','１２３','1.5','-1','1'.repeat(13)])assert.throws(()=>checkoutPayload({...v,p8591_member:bad},cart,[p],cfg,id),e=>e.code==='p8591_member',bad);
 assert.equal(checkoutPayload({...v,p8591_member:' 0123 '},cart,[p],cfg,id).p8591_member,'0123');
 assert.equal('p8591_member' in checkoutPayload({...v,payment_method:'bank',p8591_member:'123'},cart,[p],cfg,id),false,'not sent for other methods');
 assert.equal('p8591_region' in checkoutPayload({...v,payment_method:'bank',p8591_member:'123'},cart,[p],cfg,id),false,'no region for other methods');
 assert.equal(checkoutPayload({...v,p8591_member:'1'},cart,[p],cfg,id).p8591_region,'tw');
 {const hk=checkoutPayload({...v,payment_method:'p8591_hk',p8591_member:'1'},cart,[p],cfg,id);assert.equal(hk.payment_method,'p8591');assert.equal(hk.p8591_region,'hk')}
 assert.throws(()=>checkoutPayload({...v,payment_method:'p8591_hk',p8591_member:'1'},cart,[p],{...cfg,payment_methods:['bank']},id),e=>e.code==='method','HK listing needs 8591 enabled');
 assert.match(P8591_PLACED[0],/^已收到訂單！Wu Jacky 會在 12 小時內於 8591 開立您的專屬賣場，開立後保留 24 小時，請於期限內在 8591 完成購買。$/);assert.match(P8591_PLACED[1],/12 hours/);
 const [zh,en]=linepayNotice({linepay_id:'pkft4567',linepay_name:'威'});
 assert.equal(zh,'名稱：威');assert.equal(en,'Name: 威');
 assert.equal(linepayNotice({linepay_id:'other.id',linepay_name:'小明'})[0],'名稱：小明','text follows the settings');
 const until='2026-12-02T13:30:00Z';
 assert.deepEqual(p8591LineMessage('WJ-1201-AB2C',until,{subtotal:350,fee:22,payable:372}),['您好，您的訂單 WJ-1201-AB2C 已在 8591 台灣區開立專屬賣場，應付金額 NT$ 372（商品小計 NT$ 350＋8591 手續費 NT$ 22），請於 12/02 21:30 前完成購買，謝謝！','Hello, your order WJ-1201-AB2C now has a private listing on 8591 (Taiwan). Amount to pay: NT$ 372 (product subtotal NT$ 350 + 8591 fee NT$ 22). Please complete your purchase before Dec 2, 21:30 (Taiwan time). Thank you!']);
 assert.match(p8591LineMessage('WJ-1',until,{subtotal:350,fee:22,payable:372},'hk')[0],/已在 8591 香港區開立/);
 const o={payment_method:'p8591',status:'pending_review',received:0,auto_cancelled:false,p8591:{member:'1',store_until:null}};
 assert.match(p8591Status(o)[0],/^待開賣場/);assert.equal(p8591Status({...o,p8591:{member:'1',store_until:until}})[0],'已開專屬賣場（保留至 12/02 21:30）');
 assert.equal(p8591Status({...o,auto_cancelled:true}),null);assert.equal(p8591Status({...o,payment_method:'bank'}),null);
 assert.ok(CHECKOUT_ERRORS.p8591_member&&CHECKOUT_ERRORS.p8591_no_report);
});
test('gateway maps the 8591 errors',async()=>{for(const [code,error] of [['PT423','p8591_member'],['PT434','p8591_no_report']]){const h=createCheckoutHandler({client:{rpc:async(n,a)=>a.p_action==='throttle'?{data:true}:{error:{code}}},origins:[origin],turnstileSecret:'s',turnstileHostname:'h'});const r=await h(request({action:'lookup',payload:{id},secret}));assert.equal(r.status,400);assert.equal((await r.json()).error,error)}});

test('8591 fee on the page matches the server formula: 350 -> 372 (fee 22), boundaries, and three lines in both languages',async()=>{
 const {p8591Amounts,p8591AmountLines,p8591PayableSentence,p8591DigitsWarning,p8591DigitsUnusual}=await import('../checkout-service.mjs');
 // Values Jacky measured on the official 8591 fee calculator.
 for(const [sub,pay] of [[110,117],[120,127],[350,372],[5000,5319],[80,86],[94,100]])assert.deepEqual(p8591Amounts(sub),{fee_percent:6,min_fee:6,subtotal:sub,fee:pay-sub,payable:pay},`${sub} -> ${pay}`);
 assert.deepEqual(p8591Amounts(1),{fee_percent:6,min_fee:6,subtotal:1,fee:6,payable:7},'minimum fee NT$ 6');
 assert.equal(p8591Amounts(2147483647).payable,2284557071);assert.equal(p8591Amounts(350,0,0).payable,350);assert.equal(p8591Amounts(80,10,10).payable,90);
 for(const bad of [0,-1,1.5,NaN])assert.equal(p8591Amounts(bad),null);assert.equal(p8591Amounts(100,30),null);assert.equal(p8591Amounts(100,6,-1),null);
 for(let s=1;s<=20000;s++){const a=p8591Amounts(s);assert.equal(a.payable,Math.max(s+6,Number(BigInt(s)*100n/94n)),'P = max(S + 6, floor(S / 0.94)): '+s);assert.equal(a.fee,a.payable-s);assert.ok(a.fee>=6)}
 assert.deepEqual(p8591AmountLines(p8591Amounts(350)),[['商品小計：NT$ 350','8591 手續費（6%，最低 NT$ 6，由買家負擔）：NT$ 22','8591 應付金額：NT$ 372'],['Product subtotal: NT$ 350','8591 fee (6%, min. NT$ 6, paid by the buyer): NT$ 22','Amount to pay on 8591: NT$ 372']]);
 assert.match(p8591PayableSentence(p8591Amounts(350))[0],/^8591 應付金額：NT\$ 372（商品小計 NT\$ 350＋8591 手續費 NT\$ 22）$/);
 assert.equal(p8591DigitsWarning('123456'),null);assert.equal(p8591DigitsWarning('1234567'),null);
 assert.deepEqual(p8591DigitsWarning('12345'),['這個編號是 5 位數，一般 8591 會員編號是 6–7 位數，請確認是否正確','This number has 5 digits. 8591 member numbers usually have 6–7 digits. Please double-check it.']);
 assert.match(p8591DigitsWarning('12345678')[0],/8 位數/);assert.equal(p8591DigitsUnusual('1'),true);assert.equal(p8591DigitsUnusual('654321'),false);
});

test('after "ready", "opened the 8591 listing" or "contacted" the admin reopens the order from fresh data, not the cached list',async()=>{
 const {readFile}=await import('node:fs/promises');const ui=await readFile(new URL('../checkout-admin-ui.mjs',import.meta.url),'utf8'),ops=await readFile(new URL('../operations-ui.mjs',import.meta.url),'utf8');
 assert.match(ops,/async openOrder\(id,\{fresh=false\}=\{\}\)\{if\(fresh\)await refresh\(\);[^}]*return openDetail\(id,\{reread:!fresh\}\)/);
 assert.equal((ui.match(/openOrder\(order\.id,\{fresh:true\}\)/g)||[]).length,4,'含客人剛回報付款時帶去看回報');
 const admin=await readFile(new URL('../cloud-admin.mjs',import.meta.url),'utf8');assert.match(admin,/openOrder:\(id,options\)=>operationsUI\.openOrder\(id,options\)/,'the admin page passes the fresh option through');
});

test('admin page: a press while the previous action is still running gets a message instead of being silently ignored',async()=>{
 const {readFile}=await import('node:fs/promises');const admin=await readFile(new URL('../cloud-admin.mjs',import.meta.url),'utf8');
 assert.match(admin,/async function run\(fn\)\{if\(locked\)\{notify\('上一個動作還在處理中，請等畫面更新完成再按一次。',true\);return\}/);
});
