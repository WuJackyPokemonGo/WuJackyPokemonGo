// 結帳頁與其他分頁共用購物車的實際操作檢查。商品取自 data/catalog-snapshot.json，下單與所有 Supabase 請求都在本機回應，沒有真實訂單。
// Usage: node scripts/checkout-cart-sync-check.cjs [截圖目錄]；ROOT=<目錄> 驗其他版本（舊版會列出 FAIL）。
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');const assert=require('assert/strict');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),shots=process.argv[2];const results=[];
const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n').filter(l=>l.trim()).slice(0,8).join(' | '))}};
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const CART='wj_live_inquiry_cart_v1',BUY='wj_buy_now_v1';
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const base=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products.filter(p=>p.price>0&&p.status==='available').slice(0,4);assert.equal(base.length,4);
 const rows=base.map((p,i)=>({...p,price:100*(i+1),stock_quantity:9}));rows[3]={...rows[3],stock_quantity:0};
 const [X,Y,Z,OUT]=rows.map(p=>p.id),b=await chromium.launch();
 const line=(...pairs)=>pairs.map(([id,qty])=>({id,qty}));
 const session=async(cart,{start='/checkout.html',buy}={})=>{
  const ctx=await b.newContext({viewport:{width:390,height:844},locale:'zh-TW'});ctx.setDefaultTimeout(8000);
  const server={creates:[],mode:'ok',held:null};
  await ctx.route(origin+'/__seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await ctx.route(u=>!u.href.startsWith(origin),async r=>{const u=r.request().url();
   if(u.startsWith('https://challenges.cloudflare.com/'))return r.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('t'),30);return 'w'},reset:()=>{},remove:()=>{}};"});
   if(!u.includes('supabase.co'))return r.abort();
   if(u.includes('/rpc/storefront_catalog')){let o=0;try{o=JSON.parse(r.request().postData()||'{}').p_offset||0}catch{}return r.fulfill({json:o?[]:rows})}
   if(u.includes('/functions/v1/self-checkout')){const q=JSON.parse(r.request().postData()||'{}');
    if(q.action==='config')return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,max_units:20,payment_methods:['bank','p8591'],p8591:{fee_percent:6,min_fee:6},terms_version:'t',turnstile_site_key:'k',terms_zh:'測試',terms_en:'Test'}}});
    if(q.action==='create'){server.creates.push(q.payload);if(server.held)await server.held;if(server.mode==='down')return r.abort();if(server.mode!=='ok')return r.fulfill({status:400,json:{error:server.mode}});
     const total=q.payload.items.reduce((s,i)=>s+i.qty*i.expected_price,0),now=Date.now();
     return r.fulfill({json:{data:{id:q.payload.request_id,code:'TEST',payment_method:'bank',payment_reported:false,received:0,total,status:'pending_review',created_at:new Date(now).toISOString(),payment:{bank_name:'測試',bank_account:'000'},hold_until:new Date(now+36e5).toISOString(),report_until:new Date(now+72e5).toISOString(),items:[]}}})}}
   return r.fulfill({status:404,json:{}})});
  const other=await ctx.newPage();await other.goto(origin+'/__seed');const set=v=>other.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[CART,v]);await set(cart);
  const page=await ctx.newPage();page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
  if(buy){await page.goto(origin+'/__seed');await page.evaluate(([k,v])=>sessionStorage.setItem(k,JSON.stringify({...v,at:Date.now()})),[BUY,buy])}
  const go=async url=>{await page.goto(origin+url+(url.includes('?')?'&':'?')+'lang=zh');await page.waitForFunction(()=>!document.getElementById('contactCard').classList.contains('booting'))};await go(start);
  const saved=async()=>Object.fromEntries((await page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),CART)).map(i=>[i.id,i.qty]));
  const total=()=>page.innerText('#total');
  const act=async(i,which)=>{await page.locator('#items .qty-row').nth(i).locator('button').nth({minus:0,plus:1,remove:2}[which]).click();await page.waitForTimeout(80)};
  const fill=async(member)=>{await page.fill('input[name=line_id]','x');await page.fill('input[name=line_name]','測試');await page.fill('input[name=email]','buyer@example.test');await page.check(`input[name=payment_method][value=${member?'p8591':'bank'}]`);if(member)await page.fill('input[name=p8591_member]',member);await page.check('input[name=accepted_terms]');await page.waitForFunction(()=>!document.getElementById('submit').disabled)};
  const ask=async()=>{await page.click('#submit');await page.waitForSelector('#emailConfirm[open]')};
  const done=()=>page.waitForFunction(()=>!document.getElementById('result').hidden);
  const wait=ms=>page.waitForTimeout(ms??250);
  return {ctx,page,set,saved,total,act,fill,ask,done,go,server,wait}};
 const end=async s=>{assert.deepEqual(s.page.errors,[]);await s.ctx.close()};
 const stopped=async s=>{assert.equal(await s.page.locator('dialog[open]').count(),0,'確認畫面要關掉');assert.equal(s.server.creates.length,0,'不能送出');assert.match(await s.page.innerText('#message'),/購物車內容剛才有變動/)};

 await step('1 另一頁移除商品：結帳頁按＋，移除的不會跑回來',async()=>{const s=await session(line([X,1],[Y,1]));await s.set(line([X,1]));await s.wait();await s.act(0,'plus');assert.deepEqual(await s.saved(),{[X]:2});assert.match(await s.total(),/200/);await end(s)});
 await step('2 另一頁加商品：結帳頁按＋，新加的不會不見，金額一起更新',async()=>{const s=await session(line([X,1],[Y,1]));await s.set(line([X,1],[Y,1],[Z,1]));await s.wait();assert.match(await s.total(),/600/);await s.act(0,'plus');assert.deepEqual(await s.saved(),{[X]:2,[Y]:1,[Z]:1});await end(s)});
 await step('3 另一頁加商品：結帳頁移除一項，只移除那一項',async()=>{const s=await session(line([X,1],[Y,1]));await s.set(line([X,1],[Y,1],[Z,1]));await s.wait();await s.act(1,'remove');assert.deepEqual(await s.saved(),{[X]:1,[Z]:1});await end(s)});
 await step('4 送單後清除：只扣送出的品項和數量；送單中畫面不換、不能改數量',async()=>{const s=await session(line([X,1],[Y,2]));await s.fill();await s.ask();let free;s.server.held=new Promise(r=>free=r);await s.page.click('#emailOk');await s.wait();
  await s.set(line([X,1],[Y,5],[Z,1]));await s.wait();assert.match(await s.total(),/500/,'送單中金額不變');assert.equal(await s.page.locator('#items .qty-row button:enabled').count(),0);
  free();await s.done();assert.deepEqual(s.server.creates[0].items.map(i=>[i.id,i.qty]),[[X,1],[Y,2]]);assert.deepEqual(await s.saved(),{[Y]:3,[Z]:1});await end(s)});
 await step('5 確認畫面開著時購物車變動：關掉、不送出、請客人重新確認；再送一次就是新的內容和金額',async()=>{const s=await session(line([X,1]));await s.fill();await s.ask();await s.set(line([X,1],[Z,1]));await s.wait();await stopped(s);if(shots)await s.page.screenshot({path:path.join(shots,'confirm-again-390.png')});
  assert.ok(await s.page.locator('#message').evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),'訊息在畫面內');await s.ask();assert.match(await s.page.innerText('#confirmBody'),/NT\$ 400/);await s.page.click('#emailOk');await s.done();assert.deepEqual(s.server.creates[0].items.map(i=>[i.id,i.qty]),[[X,1],[Z,1]]);assert.deepEqual(await s.saved(),{});await end(s)});
 await step('6 沒收到變動通知也一樣：按下確認前會再讀一次',async()=>{const s=await session(line([X,1]));await s.fill();await s.ask();await s.page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[CART,line([X,2])]);await s.page.click('#emailOk');await s.wait();await stopped(s);await end(s)});
 await step('7 8591 編號確認畫面開著時變動：同樣重新確認',async()=>{const s=await session(line([X,1]));await s.fill('12345');await s.page.click('#submit');await s.page.waitForSelector('#digitsConfirm[open]');await s.set(line([X,3]));await s.wait();await stopped(s);await end(s)});
 await step('8 變動和這張訂單無關（加了售完商品）：確認畫面不打斷，售完商品留在購物車',async()=>{const s=await session(line([X,1]));await s.fill();await s.ask();await s.set(line([X,1],[OUT,1]));await s.wait();assert.equal(await s.page.locator('#emailConfirm[open]').count(),1);await s.page.click('#emailOk');await s.done();assert.deepEqual(await s.saved(),{[OUT]:1});await end(s)});
 await step('9 立即購買：只結這次的商品，購物車同款也不扣；另一頁變動不影響',async()=>{const s=await session(line([X,2],[Y,1]),{start:'/checkout.html?buy=now',buy:{id:X,qty:1}});await s.fill();await s.ask();await s.set(line([X,2],[Y,1],[Z,1]));await s.wait();assert.equal(await s.page.locator('#emailConfirm[open]').count(),1);await s.page.click('#emailOk');await s.done();
  assert.deepEqual(s.server.creates[0].items.map(i=>[i.id,i.qty]),[[X,1]]);assert.deepEqual(await s.saved(),{[X]:2,[Y]:1,[Z]:1});await end(s)});
 await step('10 結果待確認：畫面維持那張訂單；重試送出相同內容，成功後才扣',async()=>{const s=await session(line([X,1]));await s.fill();await s.ask();s.server.mode='down';await s.page.click('#emailOk');await s.page.waitForFunction(()=>/重試原訂單/.test(document.getElementById('submit').textContent));
  await s.set(line([X,1],[Z,1]));await s.wait();assert.match(await s.total(),/100/);assert.deepEqual(await s.saved(),{[X]:1,[Z]:1});await s.go('/checkout.html');assert.match(await s.total(),/100/,'重新整理後也顯示待確認的訂單');
  s.server.mode='ok';await s.page.waitForFunction(()=>!document.getElementById('submit').disabled);await s.page.click('#submit');await s.done();const ids=new Set(s.server.creates.map(c=>JSON.stringify(c)));assert.equal(ids.size,1,'每次送出完全相同');assert.deepEqual(await s.saved(),{[Z]:1});await end(s)});
 await step('11 立即購買的待確認訂單，改到購物車結帳頁重試：不動購物車',async()=>{const s=await session(line([X,2]),{start:'/checkout.html?buy=now',buy:{id:X,qty:1}});await s.fill();await s.ask();s.server.mode='down';await s.page.click('#emailOk');await s.page.waitForFunction(()=>/重試原訂單/.test(document.getElementById('submit').textContent));
  await s.go('/checkout.html');s.server.mode='ok';await s.page.waitForFunction(()=>!document.getElementById('submit').disabled);await s.page.click('#submit');await s.done();assert.deepEqual(await s.saved(),{[X]:2});await end(s)});
 await step('12 伺服器拒絕（價格已更新）：購物車原樣保留，補上送單期間的變動',async()=>{const s=await session(line([X,1]));await s.fill();await s.ask();s.server.mode='price_changed';let free;s.server.held=new Promise(r=>free=r);await s.page.click('#emailOk');await s.wait();await s.set(line([X,1],[Y,1]));free();await s.page.waitForFunction(()=>/價格已更新/.test(document.getElementById('message').textContent));assert.deepEqual(await s.saved(),{[X]:1,[Y]:1});assert.match(await s.total(),/300/);await end(s)});
 await step('13 按了返回修改之後購物車才變動：只更新畫面，不跳重新確認的提示',async()=>{const s=await session(line([X,1]));await s.fill();await s.ask();await s.page.click('#emailBack');await s.set(line([X,2]));await s.wait();assert.match(await s.total(),/200/);assert.equal(await s.page.innerText('#message'),'');await end(s)});
 await b.close();server.close();const ok=results.filter(Boolean).length;console.log(`\n${ok}/${results.length} passed`);process.exit(ok===results.length?0:1)})();
