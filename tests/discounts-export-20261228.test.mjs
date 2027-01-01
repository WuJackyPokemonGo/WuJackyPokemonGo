// 匯出檔遇到有折扣的單：Excel 兩張工作表對得起來；客人名單和 CRM 的 CSV 都用折後金額。
import test from 'node:test';import assert from 'node:assert/strict';import {writeFileSync,mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {execFileSync} from 'node:child_process';
import {reportWorkbook} from '../excel-export.mjs';import {buildRoster,rosterCsv} from '../customers-service.mjs';import {customerFeatures} from '../crm-features.mjs';import {crmCsv} from '../crm-export.mjs';import {createRequestState,noAnswerText} from '../request-state.mjs';
const summary={sales_twd:'0',sales_refunds_twd:'0',fees_twd:'0',expenses_twd:'0',receipts_twd:'0',cash_refunds_twd:'0',net_receipts_twd:'0'};
const order=(id,total,more={})=>({id,order_number:id,channel:'website',status:'completed',customer_alias:'客人'+id,public_subtotal_twd:String(total),private_adjustments_twd:0,received_amount_twd:total,refund_amount_twd:0,received_at:'2026-12-28T03:00:00Z',created_at:'2026-12-28T02:00:00Z',completed_at:'2026-12-28T04:00:00Z',...more});
const discount=(id,d)=>({key:'checkout_order:'+id,value:{active:true,discount:d}});
const A={source:'personal',id:'d',kind:'fixed',value:100,original:1000,amount:100,payable:900},B={source:'site',kind:'percent',value:5,original:999,amount:50,payable:949};
const data=(settings=[discount('a',A),discount('b',B),{key:'checkout_order:c',value:{active:true,discount:null}}])=>({orders:[order('a',900),order('b',949),order('c',300)],order_items:[{order_id:'a',quantity:2,sale_unit_price_twd:500},{order_id:'b',quantity:1,sale_unit_price_twd:999},{order_id:'c',quantity:3,sale_unit_price_twd:100}],app_settings:settings});
// 讀回 xlsx：[{name,rows:[{欄名:值}]}]
async function sheets(d){const f=join(mkdtempSync(join(tmpdir(),'wj-xlsx-')),'r.xlsx');writeFileSync(f,new Uint8Array(await reportWorkbook({summary,daily:[],from:'2026-12-28',to:'2026-12-28'},{created_at:'2026-12-28T05:00:00Z',data:d}).arrayBuffer()));
 return Object.fromEntries(JSON.parse(execFileSync('python3',['-c',`import zipfile,json,sys,re,xml.etree.ElementTree as E
n='{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
z=zipfile.ZipFile(sys.argv[1]);out=[]
for i,s in enumerate(E.fromstring(z.read('xl/workbook.xml')).iter(n+'sheet')):
 rows=[]
 for r in E.fromstring(z.read('xl/worksheets/sheet%d.xml'%(i+1))).iter(n+'row'):
  rows.append([(''.join(t.text or '' for t in c.iter(n+'t')) if c.get('t') else float(c.find(n+'v').text)) for c in r.iter(n+'c')])
 out.append([s.get('name'),rows])
print(json.dumps(out))`,f],{encoding:'utf8'})))}
const records=([head,...rows])=>rows.map(r=>Object.fromEntries(head.map((h,i)=>[h,r[i]])));
test('Excel：訂單有原價、折扣、折扣名稱；原價 − 折扣＝訂單金額；品項單價 × 數量加總＝原價；沒折扣的單折扣是 0',async()=>{const s=await sheets(data()),orders=records(s['訂單明細']),items=records(s['訂單品項']),unit='sale_unit_price_twd（原價，未扣訂單折扣）';
 assert.deepEqual(orders.map(o=>[o['原價'],o['折扣'],o['折扣名稱']]),[[1000,100,'個人折扣（折 NT$ 100）'],[999,50,'全館折扣（95 折）'],[300,0,'']]);
 for(const o of orders){assert.equal(o['原價']-o['折扣'],o.public_subtotal_twd,o.id);assert.equal(items.filter(i=>i.order_id===o.id).reduce((n,i)=>n+i.quantity*i[unit],0),o['原價'],o.id)}
 const h=s['訂單明細'][0];assert.equal(h[h.indexOf('public_subtotal_twd')+1],'原價');assert.ok(s['報表總覽'].some(r=>r[0]==='折扣說明'))});
test('Excel：沒有任何折扣單（包含 SQL 還沒套用）時，欄位和以前完全一樣、沒有折扣字樣',async()=>{const d=data([{key:'checkout_order:a',value:{active:true}}]),s=await sheets(d);assert.deepEqual(s['訂單明細'][0],Object.keys(d.orders[0]));assert.deepEqual(s['訂單品項'][0],['order_id','quantity','sale_unit_price_twd']);assert.equal(JSON.stringify(s).includes('折扣'),false)});
test('CSV：客人名單和 CRM 的合計都用折後金額，退款照扣；不會出現原價',()=>{const o=order('a',900,{refund_amount_twd:200,order_items:[{product_name_snapshot:'測試',quantity:2,sale_unit_price_twd:500}]}),roster=buildRoster({orders:[o],profiles:[],history:[],deals:[]});
 assert.equal(roster[0].total,700);const csv=rosterCsv(roster).split('\r\n')[1];assert.match(csv,/,1,700,/);assert.doesNotMatch(csv,/1000|900/);
 for(const ledger of [null,roster[0].purchases]){const f=customerFeatures({orders:[o],ledger});assert.equal(f.total,700);const line=crmCsv([{display_name:'客人a',features:f}]).csv.split('\r\n')[1];assert.match(line,/,700,/);assert.doesNotMatch(line,/1000/)}});
test('折扣動作沒收到回應：提示講的是折扣；其他動作、讀取失敗照舊；下一次動作不受影響',async()=>{let next=()=>{throw new TypeError('Failed to fetch')};const s=createRequestState(async()=>next()),go=(fn,action)=>s.fetch('https://x/rest/v1/rpc/'+fn,{method:'POST',body:JSON.stringify({p_action:action})}).catch(()=>{});
 for(const a of ['issue','revoke']){s.begin();await go('admin_discounts',a);assert.match(noAnswerText(s),/重新開啟這位客人.*「折扣」清單/);assert.doesNotMatch(noAnswerText(s),/訂單/)}
 s.begin();await go('admin_discounts','save_site');assert.match(noAnswerText(s),/讀取全館折扣設定/);assert.doesNotMatch(noAnswerText(s),/訂單/);
 s.begin();await go('admin_discounts','list');assert.match(noAnswerText(s),/資料沒有讀到/);
 s.begin();await go('admin_checkout','cancel');assert.match(noAnswerText(s),/重新開啟訂單確認/);
 s.begin();next=()=>({ok:true,status:200});await go('admin_discounts','issue');next=()=>({ok:false,status:503});await go('admin_discounts','list');assert.match(noAnswerText(s),/已完成，但畫面沒有更新/)});
test('Excel：用過購物餘額、存到整百的單，列出餘額折抵、實際收到、貨款、轉餘額；加總對得起來；沒有這類單時不加欄位',async()=>{const d=data([discount('a',{...A,payable:900}),{key:'checkout_order:b',value:{credit:{before:999,used:0,payable:999,deposit:1000,extra:1},settlement:{received:1000,goods:999,to_credit:1,gap:0}}},{key:'checkout_order:c',value:{credit:{before:300,used:30,payable:270}}}]);d.app_settings[0].value.credit={before:900,used:100,payable:800};
 d.orders=[order('a',800),order('b',999),order('c',270)];const s=await sheets(d),o=records(s['訂單明細']);assert.deepEqual(o.map(x=>[x['原價'],x['折扣'],x['購物餘額折抵'],x.public_subtotal_twd,x['實際收到'],x['貨款'],x['轉購物餘額']]),[[1000,100,100,800,800,800,0],[999,0,0,999,1000,999,1],[300,0,30,270,270,270,0]]);
 for(const x of o){assert.equal(x['原價']-x['折扣']-x['購物餘額折抵'],x.public_subtotal_twd);assert.equal(x['實際收到'],x['貨款']+x['轉購物餘額'])}assert.ok(s['報表總覽'].some(r=>r[0]==='購物餘額說明'));assert.equal((await sheets(data()))['訂單明細'][0].includes('實際收到'),false)});
