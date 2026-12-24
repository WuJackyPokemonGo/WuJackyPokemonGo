// 會員下單後重新整理、返回、切換 App 仍回到同一張訂單。所有連線都在本機回應，沒有真實訂單。
// Usage: node scripts/keep-order-check.cjs；ROOT=<目錄> 可驗其他版本。
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..'));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
const uid='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333',CART='wj_live_inquiry_cart_v1',BUY='wj_buy_now_v1';
const all=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products.filter(p=>p.price>0&&p.status==='available').slice(0,2).map(p=>({...p,stock_quantity:9})),[A,B]=all;
(async()=>{
 const web=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>web.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${web.address().port}`,b=await chromium.launch();
 // 假伺服器：同一個 request_id 只會有一張訂單；會員只能查自己的訂單。
 const open=async({member=true,buy=false,lang='zh',height=844}={})=>{
  const ctx=await b.newContext({viewport:{width:390,height},hasTouch:true,isMobile:true});ctx.setDefaultTimeout(9000);
  const s={orders:new Map(),creates:0,dropCreate:false,dropLookup:false,expired:false};
  const order=id=>{const t=s.orders.get(id);return {id,code:'TEST',payment_method:'bank',payment_reported:false,received:0,total:A.price,status:'pending_review',created_at:new Date(t).toISOString(),payment:{bank_name:'測試',bank_account:'000000'},hold_until:new Date(t+3e6).toISOString(),report_until:new Date(t+66e5).toISOString(),pay_closed:false,items:[]}};
  await ctx.route(u=>!u.href.startsWith(origin),async r=>{const q=r.request(),u=q.url();
   if(u.startsWith('https://challenges.cloudflare.com/'))return r.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('t'),30);return 'w'},reset:()=>{},remove:()=>{}};"});
   if(!u.includes('supabase.co'))return r.abort();
   if(u.includes('/auth/v1/token'))return r.fulfill({status:400,json:{error:'invalid_grant'}});
   if(u.includes('/rpc/storefront_catalog'))return r.fulfill({json:(q.postDataJSON()?.p_offset||0)?[]:all});
   if(u.includes('/functions/v1/self-checkout')){const d=q.postDataJSON(),a=d?.action;
    if(a==='config')return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:!member,max_units:20,payment_methods:['bank'],terms_version:'t',turnstile_site_key:'k',terms_zh:'測試',terms_en:'Test'}}});
    if(a==='create'){s.creates++;const id=d.payload.request_id;if(!s.orders.has(id))s.orders.set(id,Date.now());if(s.dropCreate){s.dropCreate=false;return r.abort()}return r.fulfill({json:{data:order(id)}})}
    if(a==='lookup'){if(s.dropLookup)return r.abort();return s.orders.has(d.payload.id)?r.fulfill({json:{data:order(d.payload.id)}}):r.fulfill({status:404,json:{error:'not_found'}})}
    return r.fulfill({status:400,json:{error:'unknown'}})}
   if(u.includes('/customer_accounts'))return r.fulfill({json:[{user_id:uid,line_id:'x',line_name:'測試',email:'buyer@example.test',fb_name:'',must_change_password:false}]});
   if(u.includes('/rest/v1/'))return r.fulfill({json:[]});return r.fulfill({status:404,json:{}})});
  await ctx.route(origin+'/__seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>shop</title>'}));
  const p=await ctx.newPage();s.errors=[];p.on('pageerror',e=>s.errors.push(e.message));await p.goto(origin+'/__seed');
  await p.evaluate(([CART,BUY,cart,buyItem,m])=>{localStorage.setItem(CART,JSON.stringify(cart));if(buyItem)sessionStorage.setItem(BUY,JSON.stringify(buyItem));if(m)localStorage.setItem('wj_member_session_v1',JSON.stringify(m))},
   [CART,BUY,buy?[{id:B.id,qty:2}]:[{id:A.id,qty:1}],buy?{id:A.id,qty:1,at:Date.now()}:null,member?{access_token:'a',refresh_token:'r',expires_at:Date.now()+36e5,user:{id:uid,email:'buyer@example.test'}}:null]);
  await p.goto(`${origin}/checkout.html?${buy?'buy=now&':''}lang=${lang}`);await ready(p);
  return {ctx,p,s,origin,done:async()=>{assert.deepEqual(s.errors,[],'頁面錯誤');await ctx.close()}}};
 const ready=p=>p.waitForFunction(()=>!document.getElementById('contactCard').classList.contains('booting'));
 const place=async(p,member=true)=>{if(!member){await p.fill('input[name=line_name]','測試');await p.fill('input[name=email]','buyer@example.test')}await p.check('input[name=payment_method][value=bank]');await p.check('input[name=accepted_terms]');await p.waitForFunction(()=>!document.getElementById('submit').disabled);await p.click('#submit');await p.click('#emailOk')};
 const shown=async p=>{await p.waitForSelector('#result',{state:'visible'});await p.waitForTimeout(700);assert.equal(await p.isVisible('#orderForm'),false,'下單表單還在');assert.ok(await p.isVisible('#payInfo'),'沒有付款資訊')};
 const params=p=>new URL(p.url()).searchParams,cart=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),CART);
 const reload=async p=>{await p.reload();await ready(p)};
 const tests=[];const add=(n,f)=>tests.push([n,f]);
 for(const buy of [false,true])for(const lang of ['zh','en'])for(const height of [844,700])add(`下單後重新整理 ${buy?'立即購買':'購物車'} ${lang} ${height}`,async()=>{
  const {p,s,done}=await open({buy,lang,height}),before=await p.evaluate(()=>history.length),want=buy?[{id:B.id,qty:2}]:[];
  await place(p);await shown(p);const id=[...s.orders.keys()][0];
  assert.equal(params(p).get('order'),id);assert.equal(params(p).get('buy'),null);assert.equal(params(p).get('lang'),lang);assert.equal(await p.evaluate(()=>history.length),before,'多了返回紀錄');
  assert.ok(await p.isVisible('#orderDone'),'完成卡不見');assert.deepEqual(await cart(p),want);
  for(let i=0;i<2;i++){await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await reload(p);await shown(p);const at=await p.evaluate(()=>{const r=document.getElementById('reportJump').getBoundingClientRect();return {top:r.top,bottom:r.bottom}});assert.ok(at.top>=0&&at.bottom<=height,'按鈕不在首屏 '+JSON.stringify(at))}
  assert.equal(s.creates,1,'重複下單');assert.deepEqual(await cart(p),want,'購物車被改動');assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),BUY),null);await done()});
 add('返回：一次就回到上一頁；去別頁再返回仍是訂單',async()=>{const {p,s,origin,done}=await open();await place(p);await shown(p);await p.goto(origin+'/__seed?x');await p.goBack();await shown(p);await p.goBack();assert.ok(p.url().endsWith('/__seed'),p.url());await p.goForward();await shown(p);assert.equal(s.creates,1);await done()});
 add('切到別的 App 再回來（含整頁被回收後重開）',async()=>{const {p,s,ctx,done}=await open();await place(p);await shown(p);
  await p.evaluate(()=>{const set=v=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'))};set('hidden');set('visible');dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))});await p.waitForTimeout(500);await shown(p);
  const url=p.url();await p.close();const q=await ctx.newPage();await q.goto(url);await ready(q);await shown(q);assert.equal(s.creates,1);await done()});
 add('登入過期：不顯示訂單，提示先登入，購物車不變',async()=>{const {p,s,done}=await open({buy:true});await place(p);await shown(p);await p.evaluate(()=>{const k='wj_member_session_v1',v=JSON.parse(localStorage.getItem(k));v.expires_at=1;localStorage.setItem(k,JSON.stringify(v))});await reload(p);assert.equal(await p.isVisible('#result'),false);assert.match(await p.textContent('#message'),/請先登入/);assert.ok(await p.isVisible('#signInNotice'));assert.deepEqual(await cart(p),[{id:B.id,qty:2}]);assert.equal(s.creates,1);await done()});
 add('別人的訂單 id：不顯示任何訂單資料，購物車不變',async()=>{const {p,origin,done}=await open();await p.goto(`${origin}/checkout.html?lang=zh&order=${other}`);await ready(p);assert.equal(await p.isVisible('#result'),false);assert.match(await p.textContent('#message'),/找不到訂單/);assert.ok(!(await p.innerText('body')).includes('000000'));assert.deepEqual(await cart(p),[{id:A.id,qty:1}]);await done()});
 add('重新整理時斷線：說明訂單還在，連線恢復後重新整理就回來',async()=>{const {p,s,done}=await open();await place(p);await shown(p);s.dropLookup=true;await reload(p);assert.equal(await p.isVisible('#result'),false);assert.match(await p.textContent('#message'),/訂單沒有消失/);s.dropLookup=false;await reload(p);await shown(p);assert.equal(s.creates,1);await done()});
 add('下單途中斷線：重新整理後重試是同一張訂單，網址才換',async()=>{const {p,s,done}=await open();s.dropCreate=true;await place(p);await p.waitForFunction(()=>/尚待確認|未確認/.test(document.getElementById('message').textContent));assert.equal(params(p).get('order'),null);await reload(p);await p.waitForFunction(()=>!document.getElementById('submit').disabled);await p.click('#submit');await shown(p);assert.equal(s.orders.size,1,'變成兩張訂單');assert.equal(params(p).get('order'),[...s.orders.keys()][0]);await reload(p);await shown(p);await done()});
 add('訪客：網址和 localStorage 都不出現訂單編號或查詢碼',async()=>{const {p,s,done}=await open({member:false});const url=p.url();await place(p,false);await shown(p);assert.equal(p.url(),url);const id=[...s.orders.keys()][0];assert.ok(!(await p.evaluate(()=>JSON.stringify({...localStorage}))).includes(id));assert.ok(await p.isVisible('#codeBox'));await done()});
 let failed=0,next=0;const worker=async()=>{while(next<tests.length){const [n,f]=tests[next++];try{await f();console.log('PASS',n)}catch(e){failed++;console.log('FAIL',n,'-',e.message.split('\n').filter(l=>l.trim()).slice(0,4).join(' | '))}}};
 await Promise.all([1,2,3,4].map(worker));await b.close();web.close();console.log(`${tests.length-failed}/${tests.length} passed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
