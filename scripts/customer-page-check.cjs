// 客人名單＋CRM 的 C3 單一客人頁與 C6 匯出，用真的後台頁面（admin.html 的版面）在瀏覽器裡跑；
// 資料全是假資料，client 是假的，不連 Supabase。Usage: node scripts/customer-page-check.cjs [screenshotDir]
// 要驗其他版本：ROOT=<目錄>。舊版名單與 CRM 收在兩層摺疊裡（8e1ce28b、625c8236）；名單改成整張卡片點開客人頁（defa7288）。
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');const {chromium}=require('playwright');const esbuild=require('esbuild');const assert=require('assert/strict');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),shots=process.argv[2]||null;const results=[];
const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n')[0])}};
const harness=`import {initCustomersUI} from './customers-ui.mjs';
const T=(d,h='12:00')=>'2026-'+d+'T'+h+':00+08:00';
const D={customer_profiles:[{id:'c1',alias:'假客人甲',other_aliases:[],contacts:[{platform:'LINE',handle:'line-secret-id'}],do_not_market:false,note_private:'',updated_at:T('11-01')},
  {id:'c2',alias:'假客人乙',other_aliases:[],contacts:[],do_not_market:true,note_private:'',updated_at:T('11-01')}],
 customer_history_purchases:[{id:'h1',customer_alias:'假客人甲',purchased_on:'2026-10-05',purchased_time:'',item_text:'皮卡丘',amount_twd:900,channel:'Threads',import_batch:'b1'}],
 crm_deals:[{id:'d1',customer_id:'c1',occurred_at:T('08-15'),items:[{text:'呱呱泡蛙',qty:2}],product_ids:[],qty:2,amount_twd:900,refund_twd:0,status:'accepted',evidence:{amount_basis:'店主報單價×2',amount_excerpt:'一隻450'}},
  {id:'d2',customer_id:'c1',occurred_at:T('11-25'),items:[{text:'耿鬼',qty:1}],product_ids:[],qty:1,amount_twd:500,refund_twd:0,status:'suggested',evidence:{amount_basis:'依交付品項對應報價：耿鬼 500',amount_excerpt:'耿鬼 500'}}],
 crm_identities:[{id:'i1',customer_id:'c1',platform:'threads',external_key:'k1',display_name:'假客人甲',folder:'inbox/a',first_seen_at:T('08-01'),last_seen_at:T('11-30'),message_count:20,customer_message_count:10,last_sender:'customer',narrative:'常買背景款。密碼：\\n4821。電話 0912-345-678'},
  {id:'i2',customer_id:'c2',platform:'threads',external_key:'k2',display_name:'假客人乙',folder:'inbox/b',first_seen_at:T('09-01'),last_seen_at:T('11-29'),message_count:5,customer_message_count:3,last_sender:'owner'}],
 crm_tags:[],crm_inquiries:[{customer_id:'c1',occurred_at:T('11-24'),category:'price',terms:['耿鬼'],product_ids:[],excerpt:'耿鬼多少',evidence:{}}],crm_followups:[],
 crm_cases:[{id:'k1',customer_id:'c1',opened_at:T('11-24'),last_at:T('11-25'),status:'done',status_source:'auto',items:['耿鬼'],product_ids:[],excerpt:'已匯',evidence:{paid_ms:Date.parse(T('11-24','20:00'))}}],
 crm_stock_waits:[],crm_tasks:[],crm_customer_meta:[],crm_settings:[],products:[{id:'p1',name_zh:'耿鬼'}],
 orders:[{id:'o-paid-0001',customer_alias:'假客人甲',status:'completed',completed_at:T('11-22'),created_at:T('11-19'),received_at:T('11-20'),public_subtotal_twd:800,private_adjustments_twd:0,received_amount_twd:800,refund_amount_twd:0,order_items:[{product_name_snapshot:'耿鬼',quantity:1}]}]};
function q(table){let rows=[...(D[table]??[])];const api={select(){return api},order(){return api},eq(k,v){rows=rows.filter(r=>r[k]===v);return api},neq(k,v){rows=rows.filter(r=>r[k]!==v);return api},like(k,p){const re=new RegExp('^'+p.replace(/%/g,'.*')+'$');rows=rows.filter(r=>re.test(r[k]??''));return api},is(){return api},
 range(a,b){return Promise.resolve({data:rows.slice(a,b+1),error:null})},then(res,rej){return Promise.resolve({data:rows,error:null}).then(res,rej)}};return api}
const client={from:q,rpc:async()=>({data:{},error:null})};
const run=async fn=>{try{await fn()}catch(e){document.body.dataset.error=e.message;console.error(e)}};
initCustomersUI({client,run,notify:m=>{document.body.dataset.notice=m},loadOrders:async()=>D.orders,showView:()=>{document.getElementById('workspace').hidden=false;document.getElementById('customersWorkspace').hidden=false}});
// Same close handler as cloud-admin.mjs
document.addEventListener('click',e=>{const b=e.target.closest('[data-close-dialog]');if(b)document.getElementById(b.dataset.closeDialog)?.close()});
document.getElementById('tabCustomers').click();`;
(async()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'customer-page-'));const entry=path.join(root,`.customer-page-entry-${process.pid}.mjs`);fs.writeFileSync(entry,harness);
 try{await esbuild.build({entryPoints:[entry],bundle:true,format:'esm',outfile:path.join(out,'h.js'),logLevel:'silent'})}finally{fs.rmSync(entry)}
 const html=fs.readFileSync(path.join(root,'admin.html'),'utf8').replace(/<script type="module"[^>]*><\/script>/,'<script type="module" src="h.js"></script>');
 fs.writeFileSync(path.join(out,'index.html'),html);
 const server=http.createServer((q,r)=>{const f=path.join(out,q.url==='/'?'index.html':q.url.split('?')[0]);if(!f.startsWith(out)||!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':'text/html'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}/`;
 const b=await chromium.launch();
 await Promise.all([390,1280].map(async width=>{const ctx=await b.newContext({viewport:{width,height:900},acceptDownloads:true});ctx.setDefaultTimeout(8000);const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin);
  await step(`${width}px：展開「更多」與「CRM」兩層摺疊後看得到名單`,async()=>{assert.equal(await p.isVisible('#crmPanel'),false,'CRM 預設收合');
   await p.click('#customersWorkspace > details.fold-legacy > summary');await p.click('#customersWorkspace details.fold-crm > summary');
   await p.waitForSelector('#customerList article',{timeout:15000});await p.waitForSelector('#crmList article',{timeout:15000})});
  // 前一項失敗時客人頁可能還開著，先關掉，才不會連累後面的項目。
  const closePage=()=>p.evaluate(()=>document.getElementById('customerDetailDialog')?.close());
  const noScroll=async()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
  await step(`${width}px：客人名單與 CRM 載入沒有錯誤`,async()=>{assert.equal(await p.evaluate(()=>document.body.dataset.error||''),'');assert.deepEqual(errors,[])});
  let rosterLine,crmLine;
  await step(`${width}px：客人名單和 CRM 卡片的次數、金額一致（3 次・NT$2,600）`,async()=>{
   rosterLine=await p.locator('#customerList article',{hasText:'假客人甲'}).locator('.customer-row-total').textContent();
   crmLine=await p.locator('#crmList article',{hasText:'假客人甲'}).locator('.crm-deal-line').textContent();
   assert.match(rosterLine,/3 次・NT\$ 2,600/);assert.match(crmLine,/成交 3 次・累計 NT\$2,600/)});
  const openFromRoster=async()=>{await closePage();await p.locator('#customerList article',{hasText:'假客人甲'}).locator('.customer-row-name').click();await p.waitForSelector('#customerDetailDialog[open] .customer-timeline li')};
  let fromRoster,fromCrm;
  await step(`${width}px：從客人名單開客人頁：統計同上、時間軸有詢問／報價／付款／訂單／交貨`,async()=>{await openFromRoster();
   fromRoster=await p.textContent('#customerDetailDialog .customer-page-stats');assert.match(fromRoster,/3 次・NT\$2,600/);
   const kinds=await p.$$eval('#customerDetailDialog .timeline-item',x=>[...new Set(x.map(li=>li.dataset.kind))].sort());assert.deepEqual(kinds,['delivery','inquiry','order','payment','quote']);
   assert.match(await p.textContent('#customerDetailDialog'),/未計入統計/);assert.ok(await noScroll(),'no horizontal scroll with the page open');
   if(shots)await p.screenshot({path:path.join(shots,`customer-page-${width}.png`),fullPage:false});
   await p.locator('#customerDetailDialog').getByRole('button',{name:'關閉'}).click()});
  await step(`${width}px：從 CRM 卡片開同一頁，數字相同`,async()=>{await closePage();await p.locator('#crmList article',{hasText:'假客人甲'}).getByRole('button',{name:'客人頁'}).click();await p.waitForSelector('#customerDetailDialog[open] .customer-timeline li');
   fromCrm=await p.textContent('#customerDetailDialog .customer-page-stats');assert.equal(fromCrm,fromRoster);await p.locator('#customerDetailDialog').getByRole('button',{name:'關閉'}).click()});
  await step(`${width}px：時間軸篩選按鈕可以只看交貨`,async()=>{await openFromRoster();for(const k of ['inquiry','quote','payment','order'])await p.click(`#customerDetailDialog .crm-chip[data-kind="${k}"]`);
   const kinds=await p.$$eval('#customerDetailDialog .timeline-item',x=>[...new Set(x.map(li=>li.dataset.kind))]);assert.deepEqual(kinds,['delivery']);await p.locator('#customerDetailDialog').getByRole('button',{name:'關閉'}).click()});
  await step(`${width}px：C6 匯出：預設排除勿發廣告；勾選後包含並標示；帳密、電話、聯絡帳號都遮掉`,async()=>{await closePage();await p.click('#crmPanel details.crm-more > summary');
   const get=async()=>{const [d]=await Promise.all([p.waitForEvent('download'),p.click('#crmExport')]);return fs.readFileSync(await d.path(),'utf8')};
   let csv=await get();assert.ok(csv.includes('假客人甲')&&!csv.includes('假客人乙'));
   await p.check('#crmExportDnm');csv=await get();const row=csv.split('\r\n').find(l=>l.startsWith('假客人乙'));assert.ok(row&&row.split(',')[2]==='是');
   for(const s of ['4821','0912-345-678','line-secret-id'])assert.ok(!csv.includes(s),'leaked '+s);assert.match(csv,/常買背景款/);
   assert.match(csv.split('\r\n').find(l=>l.startsWith('假客人甲')),/,3,2600,/,'same numbers as 客人名單')});
  await step(`${width}px：客人名單「匯出目前名單」：聯絡方式只寫平台、帳密電話遮罩、勿發廣告標示`,async()=>{
   const [d]=await Promise.all([p.waitForEvent('download'),p.click('#exportCustomers')]);const csv=fs.readFileSync(await d.path(),'utf8');
   assert.match(csv,/客人,其他名稱,聯絡平台,購買次數,合計金額/);assert.match(csv.split('\r\n').find(l=>l.startsWith('假客人甲')),/^假客人甲,,LINE,3,2600,/);
   assert.ok(!csv.includes('line-secret-id'),'no contact handle');assert.match(csv.split('\r\n').find(l=>l.startsWith('假客人乙')),/,是,/)});
  await step(`${width}px：沒有橫向捲動`,async()=>{assert.ok(await noScroll())});
  await ctx.close()}));
 await b.close();server.close();const ok=results.filter(Boolean).length;console.log(`\n${ok}/${results.length} passed`);process.exit(ok===results.length?0:1)})();
