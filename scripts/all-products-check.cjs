// 商品目錄頁尾「上架中商品清單」的前後對照與操作檢查。所有外部連線都在本機回應。
// Usage: BASE=<沒有清單的打包目錄> AFTER=<有清單的打包目錄> OUT=<截圖目錄> node scripts/all-products-check.cjs
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),assert=require('assert/strict');const {chromium,devices}=require('playwright');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.ico':'image/x-icon'};
const {BASE,AFTER,OUT}=process.env;
const snap=JSON.parse(fs.readFileSync(path.join(AFTER,'data/catalog-snapshot.json'),'utf8'));
const serve=async root=>{const w=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}
 const e=path.extname(f),h={'content-type':types[e]||'application/octet-stream'};let b=fs.readFileSync(f);if(/html|js|css|json/.test(e)){b=zlib.gzipSync(b);h['content-encoding']='gzip'}r.writeHead(200,h);r.end(b)});await new Promise(r=>w.listen(0,'127.0.0.1',r));w.origin='http://127.0.0.1:'+w.address().port;return w};
const mock=async(ctx,origin)=>ctx.route(u=>!u.href.startsWith(origin),r=>{const u=r.request().url();
 if(u.includes('/rpc/storefront_snapshot_version'))return r.fulfill({json:{catalog:snap.source_version||'0'.repeat(32),overrides:'0'.repeat(32)}});
 if(u.includes('/rpc/storefront_catalog'))return r.fulfill({json:snap.products.slice(r.request().postDataJSON().p_offset,r.request().postDataJSON().p_offset+100)});
 if(u.includes('/functions/v1/self-checkout'))return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:false,max_units:20,payment_methods:['bank'],terms_version:'t'}}});
 return r.abort()});
const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
(async()=>{
 const webs={before:await serve(path.resolve(BASE)),after:await serve(path.resolve(AFTER))},b=await chromium.launch();
 // 1. 慢速 4G（RTT 150ms、下載 1.6Mbps）、CPU 4 倍慢，交錯量測
 const perf={before:[],after:[]};
 for(let i=0;i<9;i++)for(const k of i%2?['after','before']:['before','after']){
  const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});await mock(ctx,webs[k].origin);const p=await ctx.newPage(),c=await ctx.newCDPSession(p);
  await c.send('Network.enable');await c.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:1.6e6/8,uploadThroughput:75e4/8});await c.send('Emulation.setCPUThrottlingRate',{rate:4});
  await p.addInitScript(()=>{window.m={cls:0,lcp:0};new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)m.cls+=e.value}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries())m.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true})});
  await p.goto(webs[k].origin+'/shop.html?lang=zh');await p.waitForSelector('#products .card, #products article',{timeout:30000});const cards=await p.evaluate(()=>performance.now());await p.waitForTimeout(2500);
  perf[k].push(await p.evaluate(cards=>({fcp:performance.getEntriesByName('first-contentful-paint')[0].startTime,lcp:m.lcp,cls:m.cls,cards}),cards));await ctx.close()}
 for(const k of ['fcp','lcp','cards','cls'])console.log(k,'before',med(perf.before.map(x=>x[k])).toFixed(k==='cls'?4:0),'after',med(perf.after.map(x=>x[k])).toFixed(k==='cls'?4:0));
 let bad=0;const step=async(n,f)=>{try{await f();console.log('PASS',n)}catch(e){bad++;console.log('FAIL',n,e.message.split('\n').slice(0,3).join(' | '))}};
 const open=async(k,w,lang='zh',js=true)=>{const ctx=await b.newContext({viewport:{width:w,height:844},javaScriptEnabled:js});await mock(ctx,webs[k].origin);const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));await p.goto(webs[k].origin+'/shop.html?lang='+lang);if(js)await p.waitForSelector('#products .card, #products article');return p};
 // 2. 三種寬度：清單以外的版面位置完全相同；收合時畫面一致
 for(const w of [320,390,1366])await step(`${w}px 商品區與頁尾原有內容位置不變、無橫向捲動`,async()=>{
  const geo=p=>p.evaluate(()=>[...document.querySelectorAll('.header,.toolbar,#filters,#shopRegions,#products,#products>*,.footer-links,.footer-privacy')].map(e=>{const r=e.getBoundingClientRect();return [e.id||e.className,r.x,r.y+scrollY,r.width,r.height].join()}));
  const x=await open('before',w),y=await open('after',w);await x.waitForTimeout(600);await y.waitForTimeout(600);assert.deepEqual(await geo(y),await geo(x));
  const s=y.locator('#allProducts>summary');await s.scrollIntoViewIfNeeded();const box=await s.boundingBox();assert.ok(box.height>=44);
  await y.screenshot({path:`${OUT}/closed-${w}.png`});await s.click();assert.equal(await y.locator('#allProducts li:visible').count(),0,'分類一開始收合');await y.locator('#allProducts details>summary').first().click();assert.ok(await y.locator('#allProducts li').first().isVisible());
  assert.ok(await y.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'橫向捲動');await s.scrollIntoViewIfNeeded();await y.evaluate(()=>document.querySelector('#allProducts').scrollIntoView());await y.screenshot({path:`${OUT}/open-${w}.png`});
  assert.deepEqual(y.errs,[]);await x.context().close();await y.context().close()});
 for(const lang of ['zh','en','ja','ko','vi','th','id','es','pt'])await step(`${lang} 標題與說明各只顯示一種語言`,async()=>{const p=await open('after',390,lang);await p.evaluate(()=>document.querySelectorAll('#allProducts,#allProducts details').forEach(d=>d.open=true));const n=await p.evaluate(()=>['summary','p'].map(s=>[...document.querySelectorAll('#allProducts '+s+' span')].filter(e=>e.getClientRects().length).length));assert.deepEqual(n,[1,1]);await p.context().close()});
 // 3. 抽 20 件：清單連結 → 商品頁名稱、價格相同
 const rows=[...fs.readFileSync(path.join(AFTER,'shop.html'),'utf8').matchAll(/<li[^>]*><a href="([^"]+)"[^>]*>([^<]*)<\/a>.*?<b>([^<]*)<\/b>/g)],pick=Array.from({length:20},(_,i)=>rows[Math.floor(i*rows.length/20)]);
 const p=await open('after',390);
 await step('抽 20 件：點連結開到正確商品，名稱、價格和快照一致',async()=>{for(const [,href] of pick){const id=new URL(href,'https://x/').searchParams.get('product'),want=snap.products.find(v=>v.id===id);
  await p.goto(webs.after.origin+'/shop.html?lang=zh');await p.waitForSelector('#products .card, #products article');await p.evaluate(()=>document.querySelectorAll('#allProducts,#allProducts details').forEach(d=>d.open=true));const li=p.locator(`#allProducts li:has(a[href="${href}"])`);
  assert.ok((await li.innerText()).includes(want.price==null?'請洽詢':'NT$'+want.price.toLocaleString('en-US')),want.sku);await li.locator('a').click();await p.waitForFunction(()=>document.getElementById('detailDialog')?.open);
  assert.ok((await p.innerText('#detailName')).replace(/\s/g,'').includes(want.name.replace(/\s/g,'')),want.sku+' 名稱');const price=await p.innerText('#detailPrice');assert.ok(want.price==null?!/\d/.test(price):price.replace(/\D/g,'')===String(want.price),want.sku+' 價格 '+price)}});
 // 4. 購物車流程
 await step('購物車：加入 → 查看 → 前往結帳連結，前後版本相同',async()=>{const run=async k=>{const p=await open(k,390),a=p.locator('#products .card-add:enabled').first();await a.click();await p.locator('#openCart').click();await p.waitForTimeout(400);const t=[await p.innerText('#cartItems'),await p.innerText('#cartTotal'),await p.getAttribute('#checkoutLink','href'),await p.evaluate(()=>localStorage.wj_live_inquiry_cart_v1)];assert.deepEqual(p.errs,[]);await p.context().close();return t};const x=await run('before');assert.ok(x[3].length>10);assert.deepEqual(await run('after'),x)});
 await step('購物車列出現時不會蓋住清單標題',async()=>{const p=await open('after',390);await p.locator('#products .card-add:enabled').first().click();await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(400);const o=await p.evaluate(()=>{const s=document.querySelector('#allProducts summary').getBoundingClientRect(),c=document.getElementById('cartbar').getBoundingClientRect();return [s.bottom,c.height?c.top:innerHeight]});assert.ok(o[0]<=o[1]+1,o.join());await p.screenshot({path:`${OUT}/cartbar-390.png`});await p.context().close()});
 await step('關閉 JavaScript 也能展開並讀到全部商品',async()=>{const p=await open('after',390,'zh',false);await p.evaluate(()=>document.querySelectorAll('#allProducts,#allProducts details').forEach(d=>d.open=true));assert.equal(await p.locator('#allProducts li:visible').count(),rows.length);await p.locator('#allProducts>summary').scrollIntoViewIfNeeded();await p.screenshot({path:`${OUT}/nojs-390.png`})});
 await b.close();for(const w of Object.values(webs))w.close();console.log(bad?`${bad} 項失敗`:'全部通過');process.exitCode=bad?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
