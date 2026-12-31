// 九種語言 × 320／390／1366 逐頁看版面（首頁、商品目錄、背景圖鑑、地圖、購買須知），並核對改過的用字。全部在本機回應，不連外。
// 先打包：node scripts/stage-pages.mjs <目錄>。Usage: ROOT=<打包目錄> [OUT=<截圖目錄>] node scripts/i18n-pages-check.cjs
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||'_site'),OUT=process.env.OUT,T={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const snap=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')),rows=JSON.parse(fs.readFileSync(path.join(root,'data/backgrounds.json'),'utf8')).records;
const CLAUSES=Array.from({length:16},(_,i)=>`${i+1}. 測試條款 ${i+1}`).join('\n'),
 CORS={'access-control-allow-origin':'*','access-control-allow-headers':'*'},
 CONFIG={enabled:true,terms_version:'TEST',terms_zh:CLAUSES,terms_en:CLAUSES,allow_guest_checkout:true,max_units:20,payment_methods:['bank','cardless','cardless2','p8591','linepay'],hold_minutes:60,report_grace_minutes:60};
const CARDLESS={vi:'Nộp tiền không cần thẻ',th:'ฝากเงินแบบไม่ใช้บัตร',id:'Setor tunai tanpa kartu'},TITLE={id:'Pembayaran, pengiriman, garansi',pt:'Pagamento'};
let ok=0,all=0;const step=async(n,f)=>{all++;try{await f();ok++;console.log('PASS',n)}catch(e){console.log('FAIL',n,'-',String(e.message).split('\n').slice(0,4).join(' ').slice(0,400))}};
(async()=>{
 const s=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));const o='http://127.0.0.1:'+s.address().port,b=await chromium.launch();
 const open=async(url,width,shot)=>{const phone=width<700,ctx=await b.newContext({viewport:{width,height:844},hasTouch:phone,isMobile:phone,serviceWorkers:'block',deviceScaleFactor:OUT?2:1}),p=await ctx.newPage();
  await p.route(/.*/,r=>{const u=r.request().url();if(u.startsWith(o))return r.continue();if(u.includes('/functions/v1/self-checkout'))return r.fulfill({json:{data:CONFIG},headers:CORS});if(u.includes('storefront_catalog'))return r.fulfill({json:snap.products,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});return r.abort()});
  await p.goto(o+url,{waitUntil:'load'});await p.waitForTimeout(700);if(OUT&&shot)await p.screenshot({path:path.join(OUT,shot+'.png')});return {p,ctx}};
 const noSide=async p=>{const x=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.ok(x<=0,'左右溢出 '+x)};
 for(const l of ['zh','en','ja','ko','vi','th','id','es','pt'])for(const width of [320,390,1366])for(const page of ['index','shop','backgrounds','map','guide'])await step(`${l} ${width} ${page}`,async()=>{
  const {p,ctx}=await open(`/${page}.html?lang=${l}`,width,`${page}-${l}-${width}`);try{await noSide(p);
   if(page==='index'){await p.locator('#homeInfo').scrollIntoViewIfNeeded();if(CARDLESS[l])await p.waitForFunction(t=>document.body.textContent.includes(t),CARDLESS[l],{timeout:8000});const text=await p.evaluate(()=>document.body.textContent);if(CARDLESS[l])assert.ok(text.includes(CARDLESS[l]),'無卡存款');if(TITLE[l])assert.ok(text.includes(TITLE[l]),'標題')}
   if(page==='guide')assert.deepEqual(await p.locator('nav').evaluateAll(n=>n.map(e=>e.getAttribute('aria-label')).filter(Boolean)),l==='zh'?['網站導覽','本頁目錄']:['Site navigation','On this page']);
  }finally{await ctx.close()}});
 await step('圖鑑搜「特別背卡」只剩特殊背景，舊名搜得到新名',async()=>{const {p,ctx}=await open('/backgrounds.html?lang=zh',390);
  const count=async q=>{await p.fill('#bgSearch',q);await p.waitForTimeout(600);return Number((await p.locator('#resultCount').textContent()).match(/\d+/)[0])};
  const everything=await count(''),special=await count('特別背卡');assert.ok(special>0&&special<everything&&special<=rows.filter(r=>r.type==='special').length,special+'/'+everything);assert.equal(await count('重重命運'),1);assert.ok((await p.locator('body').textContent()).includes('交疊的命運'));assert.equal(await count('聯名背卡'),0);await ctx.close()});
 await b.close();s.close();console.log(`${ok}/${all} passed`);process.exit(ok===all?0:1)})();
