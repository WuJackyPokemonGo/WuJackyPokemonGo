// 訂單成立後結帳頁步驟 01 的實際操作檢查：改成這張訂單並收合，購物車另留入口，不能再出現「購物車目前是空的」和合計 0。商品取自 data/catalog-snapshot.json，下單與所有 Supabase 請求都在本機回應，沒有真實訂單。
// Usage: node scripts/checkout-ordered-step-check.cjs [截圖目錄]；ROOT=<目錄> 驗其他版本（舊版會列出 FAIL）。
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
 const session=async(cart,{start='/checkout.html',buy,lang='zh'}={})=>{
  const ctx=await b.newContext({viewport:{width:390,height:844},locale:'zh-TW'});ctx.setDefaultTimeout(8000);
  const server={orders:{},creates:[],mode:'ok',held:null};
  await ctx.route(origin+'/__seed',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await ctx.route(u=>!u.href.startsWith(origin),async r=>{const u=r.request().url();
   if(u.startsWith('https://challenges.cloudflare.com/'))return r.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('t'),30);return 'w'},reset:()=>{},remove:()=>{}};"});
   if(!u.includes('supabase.co'))return r.abort();
   if(u.includes('/rpc/storefront_catalog')){let o=0;try{o=JSON.parse(r.request().postData()||'{}').p_offset||0}catch{}return r.fulfill({json:o?[]:rows})}
   if(u.includes('/functions/v1/self-checkout')){const q=(()=>{const t=r.request().postData()||'{}';try{return JSON.parse(t)}catch{return JSON.parse(/\{"action":"report"[^\r\n]*/.exec(t)[0])}})();
    if(q.action==='config')return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,max_units:20,allow_buyer_cancel_unpaid:true,payment_methods:['bank','p8591'],p8591:{fee_percent:6,min_fee:6},terms_version:'t',turnstile_site_key:'k',terms_zh:'測試',terms_en:'Test'}}});
    if(['lookup','cancel','report'].includes(q.action)){const o=server.orders[(q.payload||q).id];if(!o)return r.fulfill({status:404,json:{error:'not_found'}});if(q.action==='cancel')o.status='cancelled';return r.fulfill({json:{data:o}})}
    if(q.action==='create'){server.creates.push(q.payload);if(server.held)await server.held;if(server.mode==='down')return r.abort();if(server.mode!=='ok')return r.fulfill({status:400,json:{error:server.mode}});
     const total=q.payload.items.reduce((s,i)=>s+i.qty*i.expected_price,0),now=Date.now();
     const data=server.orders[q.payload.request_id]={id:q.payload.request_id,code:'WJ-TEST',payment_method:'bank',payment_reported:false,received:0,total,status:'pending_review',created_at:new Date(now).toISOString(),payment:{bank_name:'測試',bank_account:'000'},hold_until:new Date(now+36e5).toISOString(),report_until:new Date(now+72e5).toISOString(),items:q.payload.items.map(i=>({name:rows.find(p=>p.id===i.id).name,quantity:i.qty,unit_price:i.expected_price}))};return r.fulfill({json:{data}})}}
   return r.fulfill({status:404,json:{}})});
  const other=await ctx.newPage();await other.goto(origin+'/__seed');const set=v=>other.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[CART,v]);await set(cart);
  const page=await ctx.newPage();page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
  if(buy){await page.goto(origin+'/__seed');await page.evaluate(([k,v])=>sessionStorage.setItem(k,JSON.stringify({...v,at:Date.now()})),[BUY,buy])}
  const go=async url=>{await page.goto(origin+url+(url.includes('?')?'&':'?')+'lang='+(url.includes('lang=')?'zh':lang));await page.waitForFunction(()=>!document.getElementById('contactCard').classList.contains('booting'))};await go(start);
  const saved=async()=>Object.fromEntries((await page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),CART)).map(i=>[i.id,i.qty]));
  const total=()=>page.innerText('#total');
  const act=async(i,which)=>{await page.locator('#items .qty-row').nth(i).locator('button').nth({minus:0,plus:1,remove:2}[which]).click();await page.waitForTimeout(80)};
  const fill=async(member)=>{await page.fill('input[name=line_id]','x');await page.fill('input[name=line_name]','測試');await page.fill('input[name=email]','buyer@example.test');await page.check(`input[name=payment_method][value=${member?'p8591':'bank'}]`);if(member)await page.fill('input[name=p8591_member]',member);await page.check('input[name=accepted_terms]');await page.waitForFunction(()=>!document.getElementById('submit').disabled)};
  const ask=async()=>{await page.click('#submit');await page.waitForSelector('#emailConfirm[open]')};
  const done=()=>page.waitForFunction(()=>!document.getElementById('result').hidden);
  const wait=ms=>page.waitForTimeout(ms??250);
  return {ctx,page,set,saved,total,act,fill,ask,done,go,server,wait}};
 const end=async s=>{assert.deepEqual(s.page.errors,[]);await s.ctx.close()};

 const place=async s=>{await s.fill();await s.ask();await s.page.click('#emailOk');await s.done();await s.wait()};
 // 步驟 01 整張卡的狀態；任何時候都不能同時有訂單又寫購物車是空的。
 const card=p=>p.evaluate(()=>{const c=document.getElementById('items').closest('.card'),d=c.querySelector('details'),a=[...c.querySelectorAll('a')].pop(),t=document.getElementById('total');return {title:c.querySelector('h2').innerText,text:c.innerText,summary:d?.querySelector('summary').innerText,open:d?.open,rows:[...c.querySelectorAll('.item')].length,total:t.offsetParent?t.innerText:'',link:a.innerText,href:a.getAttribute('href'),wide:document.documentElement.scrollWidth>innerWidth}});
 const ordered=async(p,title,n)=>{const c=await card(p);assert.equal(c.title,title);assert.doesNotMatch(c.text,/目前是空的|is empty|NT\$ 0/);assert.equal(c.total,'');assert.equal(c.open,false,'預設收合');assert.equal(c.wide,false);if(n)assert.match(c.summary,n);return c};
 const secret=async s=>s.page.inputValue('#privateCode');

 for(const width of [320,390,1366])await step(`${width} 寬：成立後步驟 01 是這張訂單並收合；打開看得到商品；空購物車的入口回賣場`,async()=>{const s=await session(line([X,1],[Y,2]));await s.page.setViewportSize({width,height:844});await place(s);const c=await ordered(s.page,'本次訂單已成立',/3 件・NT\$ 500/);assert.equal(c.href,'shop.html');if(shots)await s.page.screenshot({path:path.join(shots,`placed-${width}.png`),fullPage:true});
  await s.page.click('.ordered-items summary');assert.equal(await s.page.locator('.ordered-items .item:visible').count(),2);if(shots)await s.page.screenshot({path:path.join(shots,`open-${width}.png`),fullPage:true});await s.page.selectOption('#language','en');const e=await card(s.page);assert.equal(e.open,true,'換語言不收起');assert.equal(e.title,'This order is placed');await end(s)});
 await step('回報付款後往上捲：仍是這張訂單，不是空購物車',async()=>{const s=await session(line([X,1]));await place(s);s.server.orders[Object.keys(s.server.orders)[0]].payment_reported=true;await s.page.click('#refreshOrder');await s.wait();await ordered(s.page,'本次訂單已成立',/1 件・NT\$ 100/);if(shots){await s.page.evaluate(()=>scrollTo(0,0));await s.page.screenshot({path:path.join(shots,'reported-390.png'),fullPage:true})}await end(s)});
 await step('購物車還有別的商品：入口寫件數並通到購物車；結帳頁正常、可再下一張',async()=>{const s=await session(line([X,1],[OUT,1]));await place(s);const c=await ordered(s.page,'本次訂單已成立');assert.match(c.link,/還有 1 項/);await s.set(line([OUT,1],[Z,1]));await s.wait();assert.match((await card(s.page)).link,/還有 2 項/,'別的分頁加商品會更新');
  await s.page.locator('.layout .card a',{hasText:'購物車還有'}).click();await s.page.waitForFunction(()=>!document.getElementById('contactCard').classList.contains('booting')&&/確認購物車/.test(document.querySelector('.layout h2').innerText));assert.match(await s.total(),/300/);await place(s);assert.equal(s.server.creates.length,2);await ordered(s.page,'本次訂單已成立',/1 件・NT\$ 300/);await end(s)});
 await step('取消後：標題改成已取消；回購物車加商品再下單正常',async()=>{const s=await session(line([X,1]));await place(s);s.page.on('dialog',d=>d.accept());await s.page.click('#cancelOrder');await s.page.waitForFunction(()=>/訂單已取消/.test(document.querySelector('.layout h2').innerText));await ordered(s.page,'訂單已取消');await s.set(line([Y,1]));await s.go('/checkout.html');const c=await card(s.page);assert.equal(c.title,'確認購物車');assert.match(c.total,/200/);assert.equal(c.link,'回賣場調整商品');await place(s);await ordered(s.page,'本次訂單已成立',/NT\$ 200/);await end(s)});
 await step('用查詢碼打開舊訂單、重新整理後回到剛才的訂單、離開再按上一頁',async()=>{const s=await session(line([X,1]));await place(s);const code=await secret(s);await s.set(line([Y,1]));await s.go('/checkout.html');assert.equal((await card(s.page)).title,'確認購物車');
  await s.page.click('#openLastOrder');await s.done();let c=await ordered(s.page,'訂單已成立',/NT\$ 100/);assert.match(c.link,/還有 1 項/);await s.page.goto(new URL('/shop.html',s.page.url()).href);await s.page.goBack();await s.page.waitForFunction(()=>document.querySelector('.layout h2'));await s.wait(600);c=await card(s.page);assert.ok(['確認購物車','訂單已成立'].includes(c.title));assert.doesNotMatch(c.text,/目前是空的/);
  await s.go('/checkout.html');await s.page.fill('#lookupCode',code);await s.page.click('#lookup');await s.done();await ordered(s.page,'訂單已成立',/NT\$ 100/);await end(s)});
 await step('沒有訂單而購物車是空的：原本的提示不變',async()=>{const s=await session([]);const c=await card(s.page);assert.equal(c.title,'確認購物車');assert.match(c.text,/購物車目前是空的/);assert.equal(c.href,'shop.html');await end(s)});
 await step('立即購買成立後：不寫購物車是空的，原本的購物車留著並有入口',async()=>{const s=await session(line([X,2],[Y,1]),{start:'/checkout.html?buy=now',buy:{id:Z,qty:1}});await place(s);const c=await ordered(s.page,'本次訂單已成立',/NT\$ 300/);assert.match(c.link,/還有 2 項/);assert.deepEqual(await s.saved(),{[X]:2,[Y]:1});await end(s)});
 for(const lang of ['zh','en','ja','ko','vi','th','id','es','pt'])await step(`語言 ${lang}：標題、明細和入口一致（結帳頁只有中英，其他語言用英文）`,async()=>{const s=await session(line([X,1],[OUT,1]),{lang});await place(s);const zh=lang==='zh',c=await ordered(s.page,zh?'本次訂單已成立':'This order is placed',zh?/查看這張訂單的商品/:/View items in this order/);assert.match(c.link,zh?/購物車還有/:/still in your cart/);if(!zh)assert.doesNotMatch(c.title+c.summary+c.link,/[\u4e00-\u9fff]/);await end(s)});
 await b.close();server.close();const ok=results.filter(Boolean).length;console.log(`\n${ok}/${results.length} passed`);process.exit(ok===results.length?0:1)})();
