import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {todayCards,todayQueue,taipeiDate} from '../today-ui.mjs';import {reportView} from '../finance-ui.mjs';
test('today cards: counts, money and which ones need attention',()=>{
 const cards=todayCards({summary:{sales_twd:'9150',receipts_twd:'450'},tasks:{low_stock:18,arrived_for_check:2}},{counts:{reported:1,awaiting_store:0,awaiting:3,store_open:1}});
 const by=Object.fromEntries(cards.map(c=>[c.key,c]));
 assert.equal(by.reported.value,1);assert.ok(by.reported.attention);assert.equal(by.to_deliver.value,2,'falls back to the report task count');
 assert.equal(by.awaiting.value,4);assert.equal(by.sales.value,'NT$ 9,150');assert.equal(by.low_stock.value,18);assert.ok(!by.awaiting_store.attention);
 assert.equal(todayCards(null,null).find(c=>c.key==='sales').value,'NT$ 0','renders with nothing loaded');
});
test('today queue: payment to confirm first, then delivery, then 8591 listings, then orders waiting for the buyer',()=>{
 const q=todayQueue({orders:[{id:'1',code:'A',state:'awaiting',status:'pending_review',created_at:'1'},{id:'2',code:'B',state:'awaiting_store',status:'pending_review',created_at:'1',payment_method:'p8591'},{id:'3',code:'C',state:'other',status:'arrived_for_check',created_at:'2'},{id:'4',code:'D',state:'reported',status:'pending_review',payment_reported:true,created_at:'3',payment_method:'cardless2',contact:{line_name:'小明'}}]});
 assert.deepEqual(q.map(o=>[o.code,o.label]),[['D','付款待確認'],['C','已付款・待交付'],['B','待開 8591 台灣區賣場'],['A','待付款']]);assert.equal(q[0].method,'無卡存款（第二家）');assert.equal(q[0].name,'小明');
});
test('今日總覽顯示海外單待聯繫（Jacky 12/07：PayMe 單在今日總覽看不到）',()=>{
 const cards=todayCards(null,{counts:{awaiting_contact:1,contacted:2,awaiting:1}});const by=Object.fromEntries(cards.map(c=>[c.key,c]));
 assert.equal(by.awaiting_contact.value,1);assert.ok(by.awaiting_contact.attention);assert.equal(by.awaiting.value,3,'contacted counts as waiting for payment');
 const q=todayQueue({orders:[{id:'9',code:'P',state:'awaiting_contact',status:'pending_review',payment_method:'payme',created_at:'1'},{id:'8',code:'R',state:'reported',status:'pending_review',payment_reported:true,payment_method:'bank',created_at:'2'}]});
 assert.deepEqual(q.map(o=>[o.code,o.label,o.method]),[['R','付款待確認','轉帳／匯款'],['P','待聯繫報價（港幣）','港幣 PayMe']]);
});
test('總覽列出所有還沒結束的單（Jacky 12/07），已完成／取消不列',()=>{
 const st=['awaiting','store_open','contacted','completed','closed','auto_cancelled','reported'];
 const q=todayQueue({orders:st.map((s,i)=>({id:String(i),code:s,state:s,status:'pending_review',payment_method:'bank',created_at:String(i)}))});
 assert.deepEqual(q.map(o=>o.code),['reported','contacted','store_open','awaiting']);assert.equal(q[3].label,'待付款');
});
test('Taipei date crosses midnight eight hours before UTC',()=>{assert.equal(taipeiDate(new Date('2026-12-05T16:30:00Z')),'2026-12-06');assert.equal(taipeiDate(new Date('2026-12-05T15:59:00Z')),'2026-12-05')});
test('report: sales first; no cost or profit figures (the shop does not track costs)',()=>{
 const v=reportView({summary:{sales_twd:'15300',receipts_twd:'500',outstanding_twd:'150',unknown_cost_rows:0,estimated_profit_twd:'100'},channels:[{orders:3},{orders:2}]});
 assert.deepEqual(v.main.map(m=>m.value),['NT$ 15,300','5 筆','NT$ 500','NT$ 150']);assert.equal(v.moreTitle,'更多金額');
 assert.deepEqual(v.more.map(([,k])=>k),['sales_refunds_twd','cash_refunds_twd','net_receipts_twd','fees_twd','expenses_twd']);
 assert.doesNotMatch(JSON.stringify(v),/成本|利潤|淨利/);
});
test('admin opens on 今日總覽',async()=>{const html=await readFile(new URL('../cloud-admin.html',import.meta.url),'utf8'),js=await readFile(new URL('../cloud-admin.mjs',import.meta.url),'utf8');
 assert.ok(html.indexOf('id="tabToday"')<html.indexOf('id="tabCatalog"'));assert.match(js,/showView\('today'\);await todayUI\.load\(\)/)});
