// 「買了會收到什麼」實際畫面檢查：商品詳情與購物車。商品取自 data/catalog-snapshot.json，Supabase 請求都在本機回應。
// Usage: node scripts/purchase-info-check.cjs [截圖目錄]；SHOTS_ONLY=1 ROOT=<目錄> 只拍圖和量位置（用來和舊版比較）。
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');const assert=require('assert/strict');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),shots=process.argv[2],only=!!process.env.SHOTS_ONLY,results=[];
const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n').filter(l=>l.trim()).slice(0,8).join(' | '))}};
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const TERMS='10. 付款核對｜收到付款回報後，本店會於 24 小時內核對並排單。\n11. 交貨時間與逾時退款｜自本店確認收款起，預計於 24～48 小時內交貨，通常可提早完成。';
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const all=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products,ok=p=>p.price>0&&p.stock_quantity>1&&p.status==='available';
 const single=all.find(p=>ok(p)&&!p.description),set=all.find(p=>/各一/.test(p.name)&&/📦 每隻/.test(p.description)&&p.price>0),ask=all.find(p=>p.status==='inquiry_only');
 const rows=[{...single},{...set,status:'available',stock_quantity:5},ask],b=await chromium.launch();
 const open=async({width=390,lang='zh',cart=[],member=false,terms=TERMS,height=width<700?844:768}={})=>{const ctx=await b.newContext({viewport:{width,height},locale:'zh-TW'});ctx.setDefaultTimeout(8000);
  await ctx.route(origin+'/__seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await ctx.route(u=>!u.href.startsWith(origin),r=>{const u=r.request().url();if(!u.includes('supabase.co'))return r.abort();
   if(u.includes('/rpc/storefront_catalog')){let o=0;try{o=JSON.parse(r.request().postData()||'{}').p_offset||0}catch{}return r.fulfill({json:o?[]:rows})}
   if(u.includes('/functions/v1/self-checkout'))return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:false,max_units:20,payment_methods:['bank'],terms_zh:terms,terms_en:'Test'}}});return r.fulfill({status:404,json:{}})});
  const p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));await p.goto(origin+'/__seed');
  await p.evaluate(([c,m])=>{localStorage.setItem('wj_live_inquiry_cart_v1',JSON.stringify(c));if(m)localStorage.setItem('wj_member_session_v1','{"access_token":"x"}')},[cart,member]);
  await p.goto(origin+'/shop.html?lang='+lang);await p.waitForFunction(()=>!document.getElementById('headerCart').disabled&&document.querySelector('.card .buy-now'));await p.waitForTimeout(400);p.done=async()=>{assert.deepEqual(p.errors,[]);await ctx.close()};return p};
 const detail=async(p,i)=>{await p.locator('#products .card').filter({has:p.locator('.product-media')}).nth(i).locator('.product-media').click();await p.waitForSelector('#detailDialog[open]');await p.waitForTimeout(250)};
 const index=async(p,want)=>p.evaluate(sku=>[...document.querySelectorAll('#products .card')].findIndex(c=>c.innerText.includes(sku)),want);
 const top=(p,ids)=>p.evaluate(ids=>{const d=document.querySelector('dialog[open]');return Object.fromEntries(ids.map(i=>{const r=document.getElementById(i).getBoundingClientRect();return [i,Math.round(r.top+d.scrollTop)]}))},ids);
 const fits=p=>p.evaluate(()=>{const d=document.querySelector('dialog[open]');return d.scrollWidth<=d.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth});
 const cart=[{id:rows[0].id,qty:1},{id:rows[1].id,qty:1}];
 if(shots)for(const width of [390,1366])for(const lang of ['zh','en']){const p=await open({width,lang,cart});const name=lang==='zh'?rows[0].name:rows[0].name_en;await detail(p,await index(p,name.slice(0,6)));
  console.log(width,lang,'detail',JSON.stringify(await top(p,['detailPrice','addCart','buyNow'])));await p.screenshot({path:path.join(shots,`detail-top-${width}-${lang}.png`)});
  await p.evaluate(()=>document.getElementById('buyNow').scrollIntoView({block:'start'}));await p.waitForTimeout(150);await p.screenshot({path:path.join(shots,`detail-buy-${width}-${lang}.png`)});await p.click('[data-close=detailDialog]');
  await p.click('#headerCart');await p.waitForTimeout(250);console.log(width,lang,'cart',JSON.stringify(await top(p,['cartTotal','checkoutLink'])));await p.screenshot({path:path.join(shots,`cart-${width}-${lang}.png`)});await p.context().close()}
 if(!only){
  await step('單隻商品：四列都在，時間取自條款，註冊連到會員頁',async()=>{const p=await open();await detail(p,await index(p,rows[0].name.slice(0,6)));const t=await p.innerText('#detailInfo');for(const re of [/每件 1 個 Mini PTC 帳號/,/透過 LINE 傳送整個帳號/,/24～48 小時內交貨/,/回報付款後 24 小時內/,/先註冊或登入會員/])assert.match(t,re);assert.equal(await p.getAttribute('#detailInfo dd a','href'),'account.html');assert.ok(await fits(p));await p.done()});
  await step('套組：寫出每套帳號數，不寫「每件 1 個」',async()=>{const p=await open();await detail(p,await index(p,rows[1].name.slice(0,6)));const t=await p.innerText('#detailInfo');assert.match(t,/每套交付 \d+ 個帳號/);assert.doesNotMatch(t,/每件 1 個/);await p.done()});
  await step('需要洽詢的商品：不寫交貨時間和結帳',async()=>{const p=await open();await detail(p,await index(p,rows[2].name.slice(0,6)));const t=await p.innerText('#detailInfo');assert.doesNotMatch(t,/小時|註冊/);await p.done()});
  await step('已登入：不再提醒註冊',async()=>{const p=await open({member:true,cart});await p.click('#headerCart');assert.doesNotMatch(await p.innerText('#cartDialog'),/註冊|需登入/);await p.done()});
  await step('條款改寫、讀不到數字：請客人看購買須知，不留舊數字',async()=>{const p=await open({terms:'11. 交貨時間依通知為準',cart});await p.click('#headerCart');const t=await p.innerText('#cartInfo');assert.match(t,/交貨時間請看購買須知/);assert.doesNotMatch(t,/\d+ 小時/);await p.done()});
  await step('購物車：在前往結帳按鈕下方；清空後不留在畫面上',async()=>{const p=await open({cart});await p.click('#headerCart');const y=await top(p,['checkoutLink','cartInfo']);assert.ok(y.cartInfo>y.checkoutLink);assert.match(await p.innerText('#checkoutHint'),/需登入會員/);assert.match(await p.innerText('#cartInfo'),/先註冊或登入會員/);p.on('dialog',d=>d.accept());await p.click('#clearCart');await p.waitForTimeout(300);assert.equal(await p.locator('#cartInfo:visible').count(),0);await p.done()});
  for(const lang of ['en','ja','ko','vi','th','id','es','pt'])await step('320 寬不橫向溢出、切換商品語言正確：'+lang,async()=>{const p=await open({width:320,lang,cart});await p.click('#headerCart');assert.ok(await fits(p));assert.doesNotMatch(await p.innerText('#cartInfo'),/小時|註冊或|\{/);await p.click('[data-close=cartDialog]');await detail(p,0);assert.ok(await fits(p));await p.done()});
 }
 await b.close();server.close();if(only)return;const good=results.filter(Boolean).length;console.log(`\n${good}/${results.length} passed`);process.exit(good===results.length?0:1)})();
