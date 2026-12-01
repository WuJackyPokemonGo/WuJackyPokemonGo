// CRM panel in a real browser with a fake client and made-up data (no Supabase, no real customers):
// C5 營運摘要, C4 問過沒買, the classification chips and cards, and same-name orders listed as 待確認.
// Usage: node scripts/crm-ui-check.cjs [screenshotDir]
const path=require('path'),fs=require('fs');const {chromium}=require('playwright');const esbuild=require('esbuild');const assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),shots=process.argv[2]||null;
const results=[];const step=async(name,fn)=>{try{await fn();results.push('PASS');console.log('PASS',name)}catch(e){results.push('FAIL');console.log('FAIL',name,'-',e.message.split('\n')[0])}};
const harness=`import {initCrmUI} from './crm-ui.mjs';
const day=n=>new Date(Date.now()-n*86400000).toISOString();
const T={crm_identities:[{id:'i1',customer_id:'c1',platform:'threads',external_key:'k1',display_name:'假客人 Amy',folder:'inbox/amy_1',first_seen_at:day(60),last_seen_at:day(2),message_count:12,customer_message_count:6,last_sender:'customer'},
  {id:'i2',customer_id:'c2',platform:'threads',external_key:'k2',display_name:'假客人 Amy',folder:'inbox/amy_2',first_seen_at:day(50),last_seen_at:day(3),message_count:8,customer_message_count:4,last_sender:'owner'},
  {id:'i3',customer_id:'c3',platform:'threads',external_key:'k3',display_name:'假客人 Bob',folder:'inbox/bob_1',first_seen_at:day(90),last_seen_at:day(1),message_count:20,customer_message_count:10,last_sender:'customer'}],
 crm_tags:[{customer_id:'c3',tag:'paid_suspected',source:'auto',evidence:[{timestamp_ms:Date.now()-20*86400000}]}],
 crm_inquiries:[{customer_id:'c1',occurred_at:day(2),category:'price',terms:['耿鬼'],product_ids:[],excerpt:'耿鬼多少',evidence:{}},{customer_id:'c3',occurred_at:day(1),category:'buy',terms:['皮卡丘'],product_ids:[],excerpt:'我要皮卡丘',evidence:{}}],
 crm_followups:[],crm_cases:[{id:'k1',customer_id:'c3',opened_at:day(30),last_at:day(20),status:'done',status_source:'auto',items:['耿鬼'],product_ids:[],excerpt:'已匯',evidence:{}},{id:'k2',customer_id:'c3',opened_at:day(1),last_at:day(1),status:'owner_to_reply',status_source:'auto',items:['皮卡丘'],product_ids:[],excerpt:'我要皮卡丘',evidence:{}}],
 crm_deals:[{id:'d1',customer_id:'c3',occurred_at:day(20),items:[{text:'耿鬼',qty:1}],product_ids:[],qty:1,amount_twd:500,refund_twd:0,status:'suggested',evidence:{amount_basis:'依交付品項對應報價：耿鬼 500'}}],
 crm_stock_waits:[],crm_tasks:[],crm_customer_meta:[],crm_settings:[],
 orders:[{id:'o1aaaaaaaa',customer_alias:'Amy',status:'completed',completed_at:day(5),created_at:day(6),received_at:day(6),public_subtotal_twd:800,private_adjustments_twd:0,received_amount_twd:800,refund_amount_twd:0}],
 customer_profiles:[{id:'c1',alias:'Amy',other_aliases:[]},{id:'c2',alias:'amy',other_aliases:[]},{id:'c3',alias:'Bob',other_aliases:[]}],
 products:[{id:'p1',name_zh:'耿鬼-寶可夢之夜'}],customer_history_purchases:[]};
function q(table){const st={rows:[...(T[table]??[])]};const api={select(){return api},order(){return api},eq(k,v){st.rows=st.rows.filter(r=>r[k]===v);return api},neq(k,v){st.rows=st.rows.filter(r=>r[k]!==v);return api},like(k,p){const re=new RegExp('^'+p.replace(/%/g,'.*')+'$');st.rows=st.rows.filter(r=>re.test(r[k]??''));return api},is(){return api},
 range(a,b){return Promise.resolve({data:st.rows.slice(a,b+1),error:null})},then(res,rej){return Promise.resolve({data:st.rows,error:null}).then(res,rej)}};return api}
const client={from:q,rpc:async()=>({data:{},error:null})};
const ui=initCrmUI({client,run:async fn=>{try{await fn()}catch(e){document.body.dataset.error=e.message}},notify:()=>{}});
ui.load().then(()=>{document.body.dataset.ready='1'}).catch(e=>{document.body.dataset.error=e.message});`;
(async()=>{
 const out=path.join(require('os').tmpdir(),'crm-ui-check');fs.mkdirSync(out,{recursive:true});
 fs.writeFileSync(path.join(root,'.crm-ui-harness.mjs'),harness);
 try{await esbuild.build({entryPoints:[path.join(root,'.crm-ui-harness.mjs')],bundle:true,format:'esm',outfile:path.join(out,'h.js'),logLevel:'silent'})}finally{fs.rmSync(path.join(root,'.crm-ui-harness.mjs'))}
 const css=fs.readFileSync(path.join(root,'admin.html'),'utf8').match(/<style>[\s\S]*?<\/style>/)[0];
 fs.writeFileSync(path.join(out,'index.html'),`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">${css}<main><section id="crmPanel" class="crm-panel"></section></main><script type=module src="h.js"></script>`);
 const http=require('http');const server=http.createServer((q,r)=>{const f=path.join(out,q.url==='/'?'index.html':q.url.split('?')[0]);if(!f.startsWith(out)||!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':'text/html'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}/`;
 const b=await chromium.launch();
 for(const width of [390,1280]){const p=await b.newPage({viewport:{width,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.goto(origin);await p.waitForFunction(()=>document.body.dataset.ready||document.body.dataset.error,null,{timeout:15000});
  await step(`${width}px：載入沒有錯誤`,async()=>{assert.equal(await p.evaluate(()=>document.body.dataset.error||''),'');assert.deepEqual(errors,[])});
  await step(`${width}px：C5 營運摘要與 C4 問過沒買都在`,async()=>{const t=await p.textContent('#crmPanel');assert.match(t,/營運摘要/);assert.match(t,/新詢問/);assert.match(t,/問過沒買/);assert.match(t,/假客人 Amy/)});
  await step(`${width}px：同名訂單列為待確認、不算給任何人`,async()=>{const t=await p.textContent('#crmPendingOrders');assert.match(t,/待確認的網站訂單 1 筆/);assert.match(t,/Amy/)});
  await step(`${width}px：客人分類（熟客／高單價／等貨）與卡片、成交待確認`,async()=>{const chips=await p.$$eval('#crmChips .crm-chip',x=>x.map(b=>b.textContent));assert.ok(chips.some(c=>c.startsWith('熟客'))&&chips.some(c=>c.startsWith('高單價')));const t=await p.textContent('#crmList');assert.match(t,/成交建議 1 筆待你確認/);assert.match(t,/假客人 Bob/)});
  await step(`${width}px：沒有橫向捲動`,async()=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))});
  if(shots)await p.screenshot({path:path.join(shots,`crm-${width}.png`),fullPage:true});await p.close()}
 await b.close();server.close();const passed=results.filter(r=>r==='PASS').length;console.log(`\n${passed}/${results.length} passed`);process.exit(passed===results.length?0:1)})();
