// 簡體搜尋、西葡文單數、下架商品按鈕的實際畫面檢查。資料取自 data/，Supabase 請求都在本機回應。
// Usage: node scripts/simplified-search-check.cjs；ROOT=<目錄> 可檢查其他版本。
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..'));const results=[];
const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n').filter(l=>l.trim()).slice(0,6).join(' | '))}};
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const all=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products,b=await chromium.launch();
 const open=async(url,rows=all)=>{const ctx=await b.newContext({viewport:{width:390,height:844},locale:'zh-TW'});ctx.setDefaultTimeout(10000);
  await ctx.route(u=>!u.href.startsWith(origin),r=>{const u=r.request().url();if(u.includes('/rpc/storefront_catalog')){let o=0;try{o=JSON.parse(r.request().postData()||'{}').p_offset||0}catch{}return r.fulfill({json:o?[]:rows})}return r.fulfill({status:404,json:{}})});
  const p=await ctx.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));await p.goto(origin+url);p.done=async()=>{assert.deepEqual(p.errors,[]);await ctx.close()};return p};
 const settle=p=>p.waitForTimeout(700);
 await step('目錄：簡體和繁體件數相同',async()=>{const p=await open('/shop.html?lang=zh');await p.waitForSelector('#products .card');
  for(const [s,z] of [['色违','色違'],['传说','傳說'],['极巨化','極巨化']]){const n=[];for(const q of [s,z]){await p.fill('#search',q);await settle(p);n.push((await p.textContent('#count')).trim())}assert.equal(n[0],n[1],s);assert.ok(parseInt(n[0])>0,s+' '+n[0]);console.log('  ',s,n[0])}await p.done()});
 await step('圖鑑：簡體和繁體結果相同',async()=>{const p=await open('/backgrounds.html?lang=zh');await settle(p);const box=p.locator('input[type=search]').first();
  for(const [s,z] of [['极巨化','極巨化'],['宝可梦中心','寶可夢中心'],['城市探险','城市探險']]){const n=[];for(const q of [s,z]){await box.fill(q);await settle(p);n.push(await p.evaluate(()=>document.getElementById('resultCount').textContent.trim()+'|'+[...document.querySelectorAll('#backgrounds [data-bg]')].map(x=>x.dataset.bg).join()))}assert.equal(n[0],n[1],s);assert.match(n[0],/BG-/,s);console.log('  ',s,n[0].split('|')[0])}await p.done()});
 const one=all.filter(p=>p.stock_quantity===1&&p.price>0).slice(0,1);assert.ok(one.length);
 for(const [l,want,count] of [['es','Queda 1 ','1 producto'],['pt','Resta 1 ','1 produto']])await step(l+' 單數',async()=>{const p=await open('/shop.html?lang='+l,one);await p.waitForSelector('#products .card');await settle(p);assert.ok((await p.innerText('#products .card')).includes(want));assert.equal((await p.textContent('#count')).trim(),count);await p.done()});
 await step('曼谷活動：關聯商品不在目錄就沒有按鈕，說明仍在',async()=>{const p=await open('/backgrounds.html?lang=zh&event=pokexciting-bangkok-2027');await p.waitForTimeout(1500);const t=await p.locator('[data-event-id="pokexciting-bangkok-2027"]').first();const s=await t.evaluate(e=>e.textContent);assert.ok(!s.includes('查看相關商品'),'仍有按鈕');assert.ok(s.includes('關聯商品目前未在公開目錄上架'),s.slice(0,200));await p.done()});
 await step('馬尼拉活動：在目錄的商品仍有按鈕',async()=>{const p=await open('/backgrounds.html?lang=zh&event=pokexciting-manila-launch-2027');await p.waitForTimeout(1500);const s=await p.locator('[data-event-id="pokexciting-manila-launch-2027"]').first().evaluate(e=>e.textContent);assert.ok(s.includes('查看相關商品'));await p.done()});
 await b.close();server.close();console.log(`${results.filter(Boolean).length}/${results.length}`);process.exitCode=results.every(Boolean)?0:1;
})();
