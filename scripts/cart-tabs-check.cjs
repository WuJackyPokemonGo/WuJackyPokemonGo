// 兩個商品目錄分頁共用購物車與追蹤清單的實際操作檢查。資料取自 data/catalog-snapshot.json，所有 Supabase 請求都在本機回應。
// Usage: node scripts/cart-tabs-check.cjs；ROOT=<目錄> 驗其他版本（舊版會列出 FAIL）。
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');const assert=require('assert/strict');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..'));const results=[];
const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n').filter(l=>l.trim()).slice(0,8).join(' | '))}};
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const CART='wj_live_inquiry_cart_v1',WATCH='wj_watchlist_v1';
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const rows=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products.filter(p=>p.price>0&&p.stock_quantity>1&&p.status==='available').slice(0,12);assert.ok(rows.length>=5);
 const b=await chromium.launch();
 const session=async({init,offline,seed}={})=>{const ctx=await b.newContext({viewport:{width:1280,height:900},locale:'zh-TW'});ctx.setDefaultTimeout(8000);if(init)await ctx.addInitScript(init);
  await ctx.route(origin+'/__seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await ctx.route(u=>!u.href.startsWith(origin),r=>{const u=r.request().url();if(offline||!u.includes('supabase.co'))return r.abort();
   if(u.includes('/rpc/storefront_catalog')){let o=0;try{o=JSON.parse(r.request().postData()||'{}').p_offset||0}catch{}return r.fulfill({json:o?[]:rows})}
   if(u.includes('/functions/v1/self-checkout'))return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,payment_methods:['bank'],terms_zh:'測試',terms_en:'Test'}}});return r.fulfill({status:404,json:{}})});
  if(seed){const p=await ctx.newPage();await p.goto(origin+'/__seed');await p.evaluate(s=>{for(const k in s)localStorage.setItem(k,s[k])},seed);await p.close()}
  const open=async()=>{const p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));await p.goto(origin+'/shop.html?lang=zh');await p.waitForFunction(()=>!document.getElementById('headerCart').disabled,null,{timeout:15000});await p.waitForTimeout(offline?200:1900);return p};
  return {ctx,open}};
 const ids=async(p,k=CART)=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]').map(i=>i.id),k);
 const count=p=>p.innerText('#headerCartCount');
 const add=async(p,i)=>{await p.locator('#products .card-add').nth(i).click();await p.waitForTimeout(150)};
 const same=async(p,want)=>p.waitForFunction(n=>document.getElementById('headerCartCount').textContent===n,String(want),{timeout:3000}).catch(async()=>assert.equal(await count(p),String(want),'畫面件數'));
 await Promise.all([
 step('輪流在兩個分頁加入：都留著，兩頁件數一致；只切換語言不會少',async()=>{const {ctx,open}=await session();const [A,B]=[await open(),await open()];
  await add(B,0);await add(A,1);await add(B,2);assert.equal((await ids(A)).length,3);await same(A,3);await same(B,3);
  await A.selectOption('#language','en');await A.waitForTimeout(300);assert.equal((await ids(A)).length,3);assert.deepEqual([...A.errors,...B.errors],[]);await ctx.close()}),
 step('另一頁的購物車視窗開著會跟著更新；移除後不會被加回來',async()=>{const {ctx,open}=await session();const [A,B]=[await open(),await open()];
  await add(A,0);await add(A,1);await same(B,2);await A.click('#headerCart');await B.click('#headerCart');
  await B.locator('#cartItems .cartitem').first().getByRole('button',{name:'移除',exact:true}).click();await A.waitForFunction(()=>document.querySelectorAll('#cartItems .cartitem').length===1);
  await A.locator('#cartItems .cartitem [aria-label^="增加數量"]').click();const cart=await A.evaluate(k=>JSON.parse(localStorage.getItem(k)),CART);assert.equal(cart.length,1);assert.equal(cart[0].qty,2);await same(B,2);
  B.on('dialog',d=>d.accept());await B.click('#clearCart');await same(A,0);assert.deepEqual(await ids(A),[]);await ctx.close()}),
 step('結帳送單後清掉的商品，舊的目錄分頁再加別的也不會加回來',async()=>{const {ctx,open}=await session();const A=await open();await add(A,0);await add(A,1);const [paid,later]=await ids(A);
  const C=await ctx.newPage();await C.goto(origin+'/__seed');await C.evaluate(([k,id])=>localStorage.setItem(k,JSON.stringify([{id,qty:1}])),[CART,later]);await same(A,1);
  await add(A,2);const left=await ids(A);assert.ok(!left.includes(paid));assert.equal(left.length,2);await ctx.close()}),
 step('追蹤清單：兩個分頁各加一項都留著，愛心同步',async()=>{const {ctx,open}=await session();const [A,B]=[await open(),await open()];const heart=(p,i)=>p.locator('#products .watch-toggle').nth(i);
  await heart(B,0).click();await heart(A,1).click();assert.equal((await ids(A,WATCH)).length,2);await A.waitForFunction(()=>document.querySelectorAll('#products .watch-toggle.on').length===2);await B.waitForFunction(()=>document.querySelectorAll('#products .watch-toggle.on').length===2);
  await heart(A,0).click();assert.equal((await ids(B,WATCH)).length,1);await ctx.close()}),
 step('購物車內容壞掉：當成空的，照樣能加入',async()=>{const {ctx,open}=await session({seed:{[CART]:'not json',[WATCH]:'{'}});const p=await open();assert.equal(await count(p),'0');await add(p,0);assert.equal((await ids(p)).length,1);assert.deepEqual(p.errors,[]);await ctx.close()}),
 step('讀寫都被瀏覽器擋住：這個分頁仍能加入、改數量、移除',async()=>{const {ctx,open}=await session({init:()=>{Storage.prototype.setItem=()=>{throw Error('blocked')};Storage.prototype.getItem=()=>{throw Error('blocked')}}});const p=await open();
  await add(p,0);await add(p,1);await same(p,2);await p.click('#headerCart');await p.locator('#cartItems [aria-label^="增加數量"]').first().click();await same(p,3);await p.locator('#cartItems').getByRole('button',{name:'移除',exact:true}).first().click();await same(p,1);assert.deepEqual(p.errors,[]);await ctx.close()}),
 step('顯示備份目錄時，不刪掉備份裡沒有的商品；讀到最新目錄才清掉已下架的',async()=>{const seed={[CART]:JSON.stringify([{id:'99999999-0000-4000-8000-000000000001',qty:1},{id:rows[0].id,qty:1}])};
  const off=await session({offline:true,seed});const p=await off.open();assert.equal((await ids(p)).length,2);assert.equal(await count(p),'1');await off.ctx.close();
  const on=await session({seed});const q=await on.open();assert.deepEqual(await ids(q),[rows[0].id]);await on.ctx.close()})]);
 await b.close();server.close();const ok=results.filter(Boolean).length;console.log(`\n${ok}/${results.length} passed`);process.exit(ok===results.length?0:1)})();
