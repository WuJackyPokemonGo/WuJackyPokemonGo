// 下單結果未明後的重試：登入失效、換帳號、斷線、重新整理、兩個分頁、改價售完、第二張單失敗。
// 所有連線都在本機回應，沒有真實訂單。Usage: node scripts/checkout-identity-check.cjs；ROOT=<目錄> 可驗其他版本；OUT=<目錄> 另存截圖。
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),OUT=process.env.OUT;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
const CART='wj_live_inquiry_cart_v1',KEY='wj_member_session_v1',CODE='wj_checkout_code_v1',PENDING='wj_checkout_pending_v1';
const users={A:{id:'aaaaaaaa-2222-4222-8222-222222222222',email:'a@example.test'},B:{id:'bbbbbbbb-3333-4333-8333-333333333333',email:'b@example.test'}};
const login=(k,expires=Date.now()+36e5)=>({access_token:k+'1',refresh_token:k+'r',expires_at:expires,user:users[k]});
const product={...JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products.find(p=>p.price>0&&p.status==='available'),price:100,stock_quantity:9,name:'測試商品甲',name_en:'Test item one'};
(async()=>{
 const web=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>web.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${web.address().port}`,b=await chromium.launch();
 // 假伺服器比照正式規則：同一識別碼重送時，身分或密鑰不同就是衝突；會員只查得到自己的訂單。
 const open=async({who='A',guest=true,lang='zh',width=390}={})=>{
  const ctx=await b.newContext({viewport:{width,height:844}});ctx.setDefaultTimeout(9000);
  const s={orders:new Map(),sent:[],create:'ok',auth:'reject',stock:product,errors:[],guest};
  const order=o=>({id:o.id,code:'TEST-'+o.id.slice(0,4),...(s.extra||{}),payment_method:s.method||'bank',payment_reported:false,received:0,total:o.total,status:'pending_review',created_at:new Date(o.at).toISOString(),payment:{bank_name:'測試',bank_account:'000000'},hold_until:new Date(o.at+3e6).toISOString(),report_until:new Date(o.at+66e5).toISOString(),pay_closed:false,items:[]});
  await ctx.route(u=>!u.href.startsWith(origin),async r=>{const q=r.request(),u=q.url(),bearer=(q.headers().authorization||'').replace('Bearer ',''),me=/^[AB]\d$/.test(bearer)?bearer[0]:null;
   if(u.startsWith('https://challenges.cloudflare.com/'))return r.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('t'),30);window.__again=()=>o.callback('t');return 'w'},reset:()=>setTimeout(window.__again,30),remove:()=>{}};"});
   if(!u.includes('supabase.co'))return r.abort();
   if(u.includes('/auth/v1/token')){const k=q.postDataJSON()?.refresh_token?.[0];if(s.auth==='drop')return r.abort();return s.auth==='ok'?r.fulfill({json:{access_token:k+'2',refresh_token:k+'r2',expires_in:3600,user:users[k]}}):r.fulfill({status:400,json:{error:'invalid_grant'}})}
   if(u.includes('/rpc/storefront_catalog'))return r.fulfill({json:(q.postDataJSON()?.p_offset||0)?[]:[s.stock]});
   if(u.includes('/functions/v1/self-checkout')){const multi=/multipart/.test(q.headers()['content-type']||''),d=multi?JSON.parse(/\{"action".*\}/.exec(q.postDataBuffer().toString('latin1'))[0]):q.postDataJSON(),a=d?.action;if(s.gate&&a!=='config'){s.waiting=(s.waiting||0)+1;await s.gate}
    if(a==='config')return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:s.guest,max_units:20,payment_methods:['bank','p8591'],allow_buyer_cancel_unpaid:true,terms_version:'t',turnstile_site_key:'k',terms_zh:'測試',terms_en:'Test'}}});
    if(a==='create'){s.sent.push({me,id:d.payload.request_id,price:d.payload.items[0].expected_price});const id=d.payload.request_id,old=s.orders.get(id);
     if(s.create==='lost')return r.abort();if(s.create==='busy')return r.fulfill({status:429,json:{error:'rate_limited'}});
     if(old&&(old.owner!==me||old.secret!==d.secret))return r.fulfill({status:409,json:{error:'conflict'}});
     if(!old){if(!['ok','landed'].includes(s.create))return r.fulfill({status:409,json:{error:s.create}});if(!me&&!s.guest)return r.fulfill({status:401,json:{error:'login_required'}});if(d.payload.items[0].expected_price!==s.stock.price)return r.fulfill({status:409,json:{error:'price_changed'}});
      s.orders.set(id,{id,owner:me,secret:d.secret,at:Date.now(),total:d.payload.items.reduce((t,i)=>t+i.expected_price*i.qty,0)})}
     return s.create==='landed'?r.abort():r.fulfill({json:{data:order(s.orders.get(id))}})}
    if(a==='lookup'){const o=s.orders.get(d.payload.id);if(s.lookup==='drop')return r.abort();if(s.lookup==='busy')return r.fulfill({status:429,json:{error:'rate_limited'}});return o&&s.lookup!=='missing'&&(o.secret===d.secret||(me&&o.owner===me))?r.fulfill({json:{data:order(o)}}):s.lookup==='missing'&&o?.secret===d.secret?r.fulfill({json:{data:order(o)}}):r.fulfill({status:404,json:{error:'not_found'}})}
    if(['cancel','report'].includes(a)&&s.orders.has(d.payload.id))return r.fulfill({json:{data:order(s.orders.get(d.payload.id))}});
    return r.fulfill({status:400,json:{error:'unknown'}})}
   if(u.includes('/customer_accounts'))return me?r.fulfill({json:[{user_id:users[me].id,line_id:'x',line_name:'會員'+me,email:users[me].email,fb_name:'',must_change_password:false}]}):r.fulfill({status:401,json:{}});
   if(u.includes('/rest/v1/'))return r.fulfill({json:[]});return r.fulfill({status:404,json:{}})});
  await ctx.route(origin+'/__seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>shop</title>'}));
  const p=await ctx.newPage();p.on('pageerror',e=>s.errors.push(e.message));await p.goto(origin+'/__seed');
  await p.evaluate(([c,k,cart,m])=>{localStorage.setItem(c,JSON.stringify(cart));if(m)localStorage.setItem(k,JSON.stringify(m))},[CART,KEY,[{id:product.id,qty:2}],who?login(who):null]);
  await p.goto(`${origin}/checkout.html?lang=${lang}`);await ready(p);
  return {ctx,p,s,origin,done:async()=>{assert.deepEqual(s.errors,[],'頁面錯誤');await ctx.close()}}};
 const ready=p=>p.waitForFunction(()=>!document.getElementById('contactCard').classList.contains('booting'));
 const usable=p=>p.waitForFunction(()=>!document.getElementById('submit').disabled);
 const place=async(p,member=true)=>{if(!member){await p.fill('input[name=line_name]','訪客');await p.fill('input[name=email]','g@example.test')}await p.check('input[name=payment_method][value=bank]');await p.check('input[name=accepted_terms]');await usable(p);await p.click('#submit');await p.click('#emailOk')};
 const says=(p,re)=>p.waitForFunction(r=>new RegExp(r).test(document.getElementById('message').textContent),re.source);
 const shown=async p=>{await p.waitForSelector('#result',{state:'visible'});await p.waitForTimeout(500)};
 const reload=async p=>{await p.reload();await ready(p)};
 const as=(p,v)=>p.evaluate(([k,v])=>v?localStorage.setItem(k,JSON.stringify(v)):localStorage.removeItem(k),[KEY,v]);
 const kept=(p,k=CODE)=>p.evaluate(k=>sessionStorage.getItem(k),k);
 const shot=(p,n)=>OUT&&p.screenshot({path:path.join(OUT,n+'.png'),fullPage:true});
 const hidden=async(p,id)=>{const t=await p.evaluate(()=>document.body.innerText+[...document.querySelectorAll('input,textarea')].map(e=>e.value).join());for(const x of [id,'測試商品甲','a@example.test','000000'])assert.ok(!t.includes(x),'露出舊單資料：'+x)};
 const tests=[];const add=(n,f)=>tests.push([n,f]);
 // 會員送出後斷線（伺服器有沒有收到都要對）；登入在重試前失效
 for(const landed of [true,false])for(const how of ['頁面沒關','重新整理'])for(const guest of [true,false])add(`憑證過期、更新收到 400：${how}・伺服器${landed?'已':'未'}收到・${guest?'開放':'不開放'}訪客`,async()=>{
  const {p,s,origin,done}=await open({guest});s.create=landed?'landed':'lost';await place(p);await says(p,/未確認|尚待確認/);const id=s.sent[0].id;
  await usable(p);s.create='ok';
  // 頁面沒關：憑證在記憶體裡過期，用調快時鐘模擬
  if(how==='頁面沒關'){await p.evaluate(()=>{const real=Date.now;Date.now=()=>real()+2*36e5});await p.click('#submit');await says(p,/登入已失效/)}
  else{const v=login('A',1);await as(p,v);await reload(p);await says(p,/原本的帳號/);assert.ok(await p.isDisabled('#submit'));await hidden(p,id)}
  assert.equal(s.sent.length,1,'用別的身分送出');assert.ok(await p.isVisible('#signInNotice'));assert.match(await p.textContent('#signInNotice'),/同一個帳號/);assert.ok(await kept(p,PENDING));assert.ok((await kept(p)).startsWith(id),'查詢碼被清掉');
  if(landed&&guest)await shot(p,how==='頁面沒關'?'expired-open':'expired-reload');
  await as(p,login('A'));await p.goto(origin+'/checkout.html?lang=zh');await ready(p);await usable(p);await p.click('#submit');await shown(p);
  assert.equal(s.orders.size,1);assert.equal(s.orders.get(id).owner,'A');assert.equal(new URL(p.url()).searchParams.get('order'),id);assert.equal(await kept(p),null,'確認後要清掉');await reload(p);await shown(p);await done()});
 add('第一次送出時登入已失效：不送出，重新登入後可以下單',async()=>{const {p,s,done}=await open();await p.evaluate(()=>{const real=Date.now;Date.now=()=>real()+2*36e5});await place(p);await says(p,/登入已失效/);assert.equal(s.sent.length,0);assert.equal(await kept(p,PENDING),null);await as(p,login('A'));await reload(p);await place(p);await shown(p);assert.deepEqual([...s.orders.values()].map(o=>o.owner),['A']);await done()});
 add('更新憑證時斷線：不送出、沒有登出，恢復後同一張單',async()=>{const {p,s,done}=await open();s.create='landed';await place(p);await says(p,/未確認/);await usable(p);s.create='ok';s.auth='drop';await p.evaluate(()=>{const real=Date.now;Date.now=()=>real()+2*36e5});await p.click('#submit');await says(p,/連不上登入服務/);assert.equal(s.sent.length,1);assert.ok(await p.evaluate(k=>localStorage.getItem(k),KEY));s.auth='ok';await usable(p);await p.click('#submit');await shown(p);assert.equal(s.orders.size,1);assert.equal(s.sent[1].me,'A');await done()});
 for(const lang of ['zh','en'])add('換成別的帳號：不顯示舊單、不能送出，換回原帳號可以確認 '+lang,async()=>{const {p,s,done}=await open({lang});s.create='landed';await place(p);await says(p,/未確認|interrupted/);const id=s.sent[0].id;s.create='ok';await as(p,login('B'));await reload(p);await says(p,/原本的帳號|its account/);assert.match(await p.textContent('#signInNotice'),/其他帳號|another account/);
  assert.ok(await p.isDisabled('#submit'));await hidden(p,id);assert.equal(s.sent.length,1);await shot(p,'other-'+lang);
  await as(p,login('A'));await reload(p);await usable(p);await p.click('#submit');await shown(p);assert.equal(s.orders.size,1);assert.equal(s.sent.at(-1).me,'A');await done()});
 add('兩個分頁：另一頁換帳號，新分頁照常下單，原分頁的舊單不會用新帳號送出',async()=>{const {p,s,ctx,origin,done}=await open();s.create='lost';await place(p);await says(p,/未確認/);s.create='ok';await as(p,login('B'));
  const q=await ctx.newPage();q.on('pageerror',e=>s.errors.push(e.message));await q.goto(origin+'/checkout.html?lang=zh');await ready(q);await place(q);await shown(q);assert.equal(s.sent.at(-1).me,'B');
  await p.evaluate(()=>{const real=Date.now;Date.now=()=>real()+2*36e5});await usable(p);await p.click('#submit');await says(p,/登入已失效/);assert.equal(s.sent.length,2);assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).user.email,KEY),'b@example.test','蓋掉另一頁的登入');await done()});
 add('兩個分頁：另一頁先更新了憑證，這一頁接著用，不會被登出',async()=>{const {p,s,done}=await open();s.create='landed';await place(p);await says(p,/未確認/);s.create='ok';await as(p,{...login('A',Date.now()+9e7),access_token:'A3',refresh_token:'Ar3'});await p.evaluate(()=>{const real=Date.now;Date.now=()=>real()+2*36e5});await usable(p);await p.click('#submit');await shown(p);assert.equal(s.sent[1].me,'A');assert.equal(s.orders.size,1);await done()});
 add('訪客單結果未明後登入會員：仍是同一張訪客單，查詢碼照樣顯示',async()=>{const {p,s,done}=await open({who:null});s.create='landed';await place(p,false);await says(p,/查詢碼/);const id=s.sent[0].id;s.create='ok';await as(p,login('A'));await reload(p);await usable(p);await p.click('#submit');await shown(p);assert.equal(s.orders.size,1);assert.equal(s.sent[1].me,null);assert.ok(await p.isVisible('#codeBox'));assert.ok((await p.inputValue('#privateCode')).startsWith(id));assert.equal(new URL(p.url()).searchParams.get('order'),null);await done()});
 add('會員單成立但用會員身分查不到：查詢碼留著並顯示',async()=>{const {p,s,done}=await open();s.lookup='missing';await place(p);await shown(p);assert.ok(await p.isVisible('#codeBox'));assert.ok(await kept(p));await done()});
 add('會員單成立但確認時斷線：查詢碼先留著；重新整理查到後才清掉',async()=>{const {p,s,done}=await open();s.lookup='drop';await place(p);await shown(p);assert.ok(await kept(p));s.lookup=null;await reload(p);await shown(p);assert.equal(await kept(p),null);await done()});
 for(const who of ['A',null])add('已成立但回應遺失，重試和查詢都說太頻繁：說結果未確認，不叫客人付款；之後重試是同一張（'+(who?'會員':'訪客')+'）',async()=>{const {p,s,done}=await open({who});s.create='landed';await place(p,!!who);await says(p,/未確認/);s.create=s.lookup='busy';await usable(p);await p.click('#submit');await p.waitForTimeout(700);const m=await p.textContent('#message');assert.match(m,/尚待確認.*不要重新下單或付款/);assert.doesNotMatch(m,/請先完成付款/);s.create='ok';s.lookup=null;await usable(p);await p.click('#submit');await shown(p);assert.equal(s.orders.size,1);await done()});
 add('瀏覽器封鎖網站資料：說明原因並給官方 LINE',async()=>{const {ctx,p,s,origin}=await open();const q=await ctx.newPage();q.on('pageerror',e=>s.errors.push(e.message));await q.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}}));await q.goto(origin+'/checkout.html?lang=zh');await ready(q);assert.match(await q.innerText('#signInNotice'),/封鎖了網站資料/);assert.match(await q.getAttribute('#signInLink','href'),/lin\.ee/);assert.doesNotMatch(await q.innerText('body'),/正在載入購物車/);await shot(q,'storage-blocked');await ctx.close()});
 add('只封鎖 sessionStorage：說明原因並給官方 LINE',async()=>{const {ctx,p,s,origin}=await open();for(const q0 of ['','&buy=now']){const q=await ctx.newPage();q.on('pageerror',e=>s.errors.push(e.message));await q.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('blocked','SecurityError')}}));await q.goto(origin+'/checkout.html?lang=zh'+q0);await ready(q);assert.match(await q.innerText('#signInNotice'),/封鎖了網站資料/);assert.match(await q.getAttribute('#signInLink','href'),/lin\.ee/);assert.doesNotMatch(await q.innerText('body'),/正在載入購物車/)}assert.deepEqual(s.errors,[]);await ctx.close()});
 // 操作途中另一個分頁換帳號或登出：結果回來前後，切換語言、跨過期限、回到頁面，都看不到原本會員的資料
 for(const method of ['bank','p8591'])for(const what of ['更新','取消','回報','下單'])for(const next of ['B',null]){if(method==='p8591'&&what==='回報')continue;add(`${method}・${what}途中${next?'換帳號':'登出'}：資料不回來，換回來才顯示`,async()=>{
  const {p,s,ctx,origin,done}=await open(),q=await ctx.newPage();await q.goto(origin+'/__seed');p.on('dialog',d=>d.accept());s.method=method;
  s.extra={contact:{line_name:'會員A',line_id:'line-of-a',email:'a@example.test'},...(method==='p8591'?{p8591:{member:'1234567',payable:128}}:{})};
  const secret=async when=>{const t=await p.evaluate(()=>document.body.innerText);for(const x of ['a@example.test','會員A','line-of-a','TEST-','000000','128','下單成功'])assert.ok(!t.includes(x),when+'露出 '+x)};
  const redraw=async when=>{await secret(when);for(const l of ['en','zh']){await p.selectOption('#language',l);await secret(when+'・切換語言')}await p.evaluate(()=>{const real=Date.now;Date.now=()=>real()+51*6e4});await p.waitForTimeout(1300);await secret(when+'・跨過期限');await p.evaluate(()=>{dispatchEvent(new Event('focus'));dispatchEvent(new Event('online'));dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))});await p.waitForTimeout(200);await secret(when+'・回到頁面');await p.selectOption('#language','en');await secret(when+'・再切換語言');await p.selectOption('#language','zh')};
  let open_;const hold=()=>{s.waiting=0;s.gate=new Promise(r=>{open_=r})};
  if(what!=='下單'){await place(p);await shown(p)}hold();
  if(what==='更新')await p.click('#refreshOrder');if(what==='取消')await p.click('#cancelOrder');if(what==='下單')await place(p);
  if(what==='回報'){await p.fill('[name=last_five]','12345');await p.fill('[name=amount]','200');await p.setInputFiles('#proofInput',{name:'a.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});await p.waitForSelector('#proofList li');await p.click('#report')}
  await p.waitForTimeout(400);assert.ok(s.waiting>0,'沒有還在等的請求');await as(q,next?login(next):null);await p.waitForTimeout(150);await redraw('結果回來前');
  open_();s.gate=null;await p.waitForTimeout(500);await redraw('結果回來後');await as(q,login('A',Date.now()+36e6));await p.waitForSelector('#result',{state:'visible'});assert.ok((await p.innerText('#contactList')).includes('line-of-a'));assert.ok(await p.isVisible('#memberBar'));await q.close();await done()})}
 // 載入途中登入失效、登出或換帳號：載入完卡片要在，看不到前一位會員的資料
 for(const guest of [true,false])for(const how of ['登出','換帳號','登入失效','換走又換回'])add(`載入途中${how}・${guest?'開放':'不開放'}訪客：卡片、付款方式、條款、送出鍵都在`,async()=>{const {p,s,ctx,origin,done}=await open({guest}),q=await ctx.newPage();await q.goto(origin+'/__seed');
  if(how==='登入失效')await as(q,login('A',1));let go;const wait=new Promise(r=>{go=r});await ctx.route(u=>u.href.includes('self-checkout')||u.href.includes('/auth/v1/token'),async r=>{await wait;await r.fallback()});
  await p.goto(origin+'/checkout.html?lang=zh',{waitUntil:'commit'});await p.waitForFunction(()=>document.getElementById('contactCard')?.classList.contains('booting'));await p.waitForTimeout(400);
  if(how==='登出')await as(q,null);if(how==='換帳號')await as(q,login('B'));if(how==='換走又換回'){await as(q,login('B'));await p.waitForTimeout(100);await as(q,login('A'))}await p.waitForTimeout(150);go();await ready(p);await p.waitForTimeout(400);
  const back=how==='換走又換回',look=async when=>{for(const id of ['#contactCard','#submit','#twMethods','#terms'])assert.ok(await p.evaluate(x=>{const e=document.querySelector(x);return !!e&&(x==='#terms'?e.textContent.includes('測試'):true)&&!document.getElementById('contactCard').classList.contains('put-away')&&!document.getElementById('contactCard').hidden},id),when+' '+id);assert.ok(await p.isVisible('#contactCard'),when);if(guest||back)for(const id of ['#submit','#twMethods','input[name=email]'])assert.ok(await p.isVisible(id),when+' '+id);
   const t=await p.evaluate(()=>document.body.innerText+[...document.querySelectorAll('input,textarea')].map(e=>e.value).join());assert.equal(/a@example\.test|會員A/.test(t),back,when+' 會員資料')};
  await look('載入完');if(!back){await shot(p,`reopen-${guest}-${how}`);await as(q,login('A'));await p.waitForTimeout(300);await look('登入回來');assert.match(await p.innerText('#signInNotice'),/重新整理/)}await reload(p);assert.ok(await p.isVisible('#contactCard'));if(!back)assert.ok(await p.isVisible('#memberBar'));await q.close();await done()});
 // 上一張訂單
 for(const why of ['price_changed','check_order'])add('訪客第二張單失敗（'+why+'）：重新整理後仍能回到第一張',async()=>{const {p,s,origin,done}=await open({who:null});await place(p,false);await shown(p);const first=s.sent[0].id;await p.evaluate(([k,c])=>localStorage.setItem(k,JSON.stringify(c)),[CART,[{id:product.id,qty:1}]]);await reload(p);s.create=why;await place(p,false);await says(p,/價格已更新|請檢查/);await reload(p);await p.click('#openLastOrder');await shown(p);assert.ok((await p.inputValue('#privateCode')).startsWith(first));await done()});
 add('訪客第二張單斷線：先看第一張，重新整理後第二張仍可重試',async()=>{const {p,s,done}=await open({who:null});await place(p,false);await shown(p);const first=s.sent[0].id;await p.evaluate(([k,c])=>localStorage.setItem(k,JSON.stringify(c)),[CART,[{id:product.id,qty:1}]]);await reload(p);s.create='lost';await place(p,false);await says(p,/尚待確認|未確認/);await p.click('#openLastOrder');await shown(p);assert.ok((await p.inputValue('#privateCode')).startsWith(first));assert.match(await p.textContent('#message'),/上一張/);await reload(p);s.create='ok';await usable(p);await p.click('#submit');await shown(p);assert.equal(s.orders.size,2);assert.ok(!(await p.inputValue('#privateCode')).startsWith(first));await done()});
 // 重試畫面
 for(const lang of ['zh','en'])for(const [name,now] of [['改價',{price:999}],['售完',{status:'sold_out',stock_quantity:0}],['下架',{id:'99999999-9999-4999-8999-999999999999'}]])add(`重試畫面用原單內容：${name} ${lang}`,async()=>{const {p,s,done}=await open({lang});s.create='landed';await place(p);await says(p,/未確認|interrupted/);s.stock={...product,...now};await reload(p);const items=await p.innerText('#items'),total=await p.innerText('#total');
  assert.match(items,/NT\$ 100 × 2/);assert.match(total,/NT\$ 200$/);assert.ok(items.includes(lang==='zh'?'測試商品甲':'Test item one'));assert.match(items,lang==='zh'?/目前供貨：/:/Availability now:/);if(now.price)assert.match(items,/999/);if(now.status)assert.match(items,/已售完|Sold out/);if(now.id)assert.match(items,/已下架|No longer listed/);
  await shot(p,`retry-${lang}-${name}`);s.create='ok';await usable(p);await p.click('#submit');await shown(p);assert.equal(s.sent[1].price,100);assert.equal(s.orders.size,1);await done()});
 let failed=0,next=0;const worker=async()=>{while(next<tests.length){const [n,f]=tests[next++];try{await f();console.log('PASS',n)}catch(e){failed++;console.log('FAIL',n,'-',e.message.split('\n').filter(l=>l.trim()).slice(0,4).join(' | '))}}};
 await Promise.all([1,2,3,4].map(worker));await b.close();web.close();console.log(`${tests.length-failed}/${tests.length} passed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
