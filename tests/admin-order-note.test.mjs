// 後台客人備註：不能漏看，也不能當成 HTML。畫面實際操作另見 scripts/admin-notes-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {fakeDocument} from './fake-dom.mjs';
import {noteForConfirm,noteBox,noteLine,noteTitle,isSelfOrder,createNotes,fillNotes} from '../order-note.mjs';
import {actionRows} from '../checkout-admin-ui.mjs';
import {todayQueue} from '../today-ui.mjs';
import {createOpenOrders} from '../open-orders.mjs';
import {customerTimeline} from '../customer-page.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const withDoc=async f=>{const had=Object.getOwnPropertyDescriptor(globalThis,'document');globalThis.document=fakeDocument();try{return await f(globalThis.document)}finally{if(had)Object.defineProperty(globalThis,'document',had);else delete globalThis.document}};
const client=(rows,log,fail)=>({from:t=>({select:c=>({in:async(k,ids)=>{log.push([t,c,ids]);return fail?.on?{error:Error('x')}:{data:rows.filter(r=>ids.includes(r.id))}}})})});
const LONG='字'.repeat(1990)+'🙏👨‍👩‍👧',NOWRAP='W'.repeat(2000),HTML='<img src=x onerror=alert(1)>\n<b>粗體</b>';
test('清單顯示全文：換行、表情、HTML 字樣、超長無空格、2,000 字都一字不少，不當成 HTML',()=>withDoc(()=>{
 for(const v of ['第一行\r\n\r\n第二行 🙏',HTML,NOWRAP,LONG]){const line=noteLine(v);assert.equal(line.textContent,'📝 客人備註：'+v.replace(/\r\n/g,'\n'));assert.equal(line.className,'row-note');assert.equal(line.querySelectorAll('img').length+line.querySelectorAll('b').length,0)}
 assert.doesNotMatch(read('order-note.mjs').replace(/\/\/.*/g,''),/innerHTML|insertAdjacentHTML/);
}));
test('真的沒有才寫「無」；沒讀到（undefined）寫讀取失敗，兩者樣式不同',()=>withDoc(()=>{
 for(const v of [null,'',' \n ']){const a=noteLine(v),b=noteBox(v);assert.equal(a.textContent,'📝 客人備註：無');assert.equal(b.textContent,'📝 客人備註：無');assert.ok(a.classList.contains('is-empty')&&b.classList.contains('is-empty'));assert.equal(noteForConfirm(v),'\n\n📝 客人備註：無')}
 for(const t of [noteLine(undefined).textContent,noteBox(undefined).textContent,noteForConfirm(undefined)]){assert.match(t,/客人備註：讀取失敗/);assert.doesNotMatch(t,/無/)}
 assert.ok(!noteLine('有').classList.contains('is-empty'));assert.equal(noteLine('','📝 訂單備註').textContent,'📝 訂單備註：無');
}));
test('確認視窗：短的全部附上；太長或太多行會寫明全文在哪裡',()=>{
 assert.equal(noteForConfirm('晚上再聯絡\n謝謝'),'\n\n📝 客人備註：\n晚上再聯絡\n謝謝');
 for(const v of ['字'.repeat(2000),'a\n'.repeat(149)+'a']){const t=noteForConfirm(v);assert.ok(t.length<400);assert.ok(t.split('\n').length<20);assert.match(t,/備註較長，全文在訂單上方/)}
 assert.match(noteForConfirm('👨‍👩‍👧'.repeat(301)),/👨‍👩‍👧…\n/);
});
test('詳情區塊：完整文字、純文字',()=>withDoc(()=>{const html=HTML+'長'.repeat(1900),box=noteBox(html);assert.equal(box.querySelector('.note-text').textContent,html);assert.equal(box.querySelector('.note-title').textContent,'📝 客人備註');assert.equal(box.querySelectorAll('img').length,0)}));
test('補備註：先寫讀取中，讀到才換；沒回傳的那張寫讀取失敗、不存成「無」，下次再讀',()=>withDoc(async doc=>{
 const log=[],fail={on:false},rows=[{id:'a',customer_note:'要台灣背景'},{id:'b',customer_note:''}],notes=createNotes(client(rows,log,fail),2),mk=()=>['a','b','c'].map(id=>[id,doc.createElement('div')]),text=r=>r.map(x=>x[1].textContent);
 const one=mk(),warn=[],wait=fillNotes(notes,one,m=>warn.push(m.textContent));for(const t of text(one))assert.equal(t,'📝 客人備註：讀取中…');await wait;
 assert.equal(text(one)[0],'📝 客人備註：要台灣背景');assert.equal(text(one)[1],'📝 客人備註：無');assert.match(text(one)[2],/讀取失敗/);assert.match(warn[0],/1 張訂單的備註讀取失敗/);
 rows.push({id:'c',customer_note:null});const two=mk();await fillNotes(notes,two);assert.equal(text(two)[2],'📝 客人備註：無');assert.deepEqual(log.map(x=>x[2]),[['a','b'],['c'],['c']],'讀過的不重讀');
 const late=[['d',doc.createElement('div')]],p=fillNotes(notes,late);notes.clear();await p;assert.equal(late[0][1].textContent,'📝 客人備註：讀取中…','登出後回來的結果不用');
}));
test('一批失敗不影響別批；整批失敗每一張都寫讀取失敗，沒有一張寫「無」',()=>withDoc(async doc=>{
 const fail={on:true},log=[],notes=createNotes(client([{id:'a',customer_note:''}],log,fail),2),rows=['a','b','c'].map(id=>[id,doc.createElement('div')]),warn=[];await fillNotes(notes,rows,m=>warn.push(m.textContent));
 for(const [,r] of rows){assert.match(r.textContent,/讀取失敗/);assert.doesNotMatch(r.textContent,/無/)}assert.equal(log.length,2);assert.match(warn[0],/3 張訂單的備註讀取失敗/);
 const thrown=createNotes({from:()=>({select:()=>({in:async()=>{throw Error('offline')}})})}),r=[['a',doc.createElement('div')]];await fillNotes(thrown,r);assert.match(r[0][1].textContent,/讀取失敗/);
}));
test('手動訂單維持「訂單備註」；自助單用下單時寫入的聯絡欄格式分辨',()=>{
 const self={channel:'website',customer_contact_private:'LINE ID: （未填）｜LINE 名稱: 買家｜Email: a@example.com'};assert.equal(isSelfOrder(self),true);
 for(const o of [{...self,channel:'line'},{channel:'website',customer_contact_private:'LINE ID: abc'},{channel:'website'},null])assert.equal(isSelfOrder(o),false);
 assert.equal(noteTitle(true),'📝 客人備註');assert.equal(noteTitle(false),'📝 訂單備註');
 assert.match(readFileSync(new URL('../supabase/review/self-checkout.sql',import.meta.url),'utf8'),/'LINE ID: '\|\|coalesce\([^\n]*'｜LINE 名稱: '/);
});
test('現在要處理：自助單寫客人備註、手動單寫訂單備註；還沒讀到的先寫讀取中',()=>withDoc(async doc=>{
 const base={status:'arrived_for_check',state:'to_deliver',total:1,created_at:'2026-12-29T00:00:00Z',contact:{line_name:'甲'}},orders=[{...base,id:'a',code:'WJ-1',customer_note:LONG},{...base,id:'b',code:'#2',manual:true,customer_note:'自己寫的'},{...base,id:'c',code:'#3',manual:true,customer_note:''},{...base,id:'d',code:'WJ-4'}];
 const notes=createNotes(client([{id:'d',customer_note:''}],[])),list=actionRows(orders,()=>{},Date.parse('2026-12-29T01:00:00Z'),notes),host=doc.createElement('div');host.append(...list);const t=()=>Object.fromEntries(list.map(r=>[r.querySelector('button').dataset.order,r.querySelector('.row-note').textContent]));
 assert.deepEqual(t(),{a:'📝 客人備註：'+LONG,b:'📝 訂單備註：自己寫的',c:'📝 訂單備註：無',d:'📝 客人備註：讀取中…'});await new Promise(r=>setTimeout(r));assert.equal(t().d,'📝 客人備註：無');
}));
test('等客人付款：帶著備註；沒讀到保持 undefined，不變成空字串',()=>{const o={id:'a',code:'WJ-1',state:'awaiting',status:'awaiting_payment',total:1,created_at:'2026-12-29T00:00:00Z'};
 assert.equal(todayQueue({orders:[{...o,customer_note:'要背景'}]})[0].customer_note,'要背景');assert.equal(todayQueue({orders:[o]})[0].customer_note,undefined)});
test('orders 表補進來的單也分得出自助和手動',async()=>{const row=(id,x)=>({id,order_number:id,channel:'website',status:'arrived_for_check',public_subtotal_twd:1,private_adjustments_twd:0,received_amount_twd:1,refund_amount_twd:0,created_at:'2026-12-29T00:00:00Z',customer_note:null,...x}),rows=[row('1',{customer_contact_private:'LINE ID: a｜LINE 名稱: 甲｜Email: b'}),row('2',{channel:'line',customer_contact_private:''})];
 const q={select:()=>q,or:()=>q,order:()=>q,range:async()=>({data:rows})},open=createOpenOrders({client:{from:()=>q},rpc:async()=>({orders:[],counts:{to_deliver:0}})}),list=(await open.load()).orders;assert.deepEqual(Object.fromEntries(list.map(o=>[o.id,[o.self,o.customer_note]])),{1:[true,''],2:[false,'']})});
test('客人頁時間軸的網站訂單帶著備註和種類',()=>{const contact='LINE ID: a｜LINE 名稱: 甲｜Email: b',at='2026-12-29T00:00:00Z';
 const ev=customerTimeline({crm:{orders:[{id:'x',created_at:at,status:'pending_review',channel:'website',customer_contact_private:contact,customer_note:HTML},{id:'y',created_at:at,status:'pending_review',channel:'line',customer_note:''}]}}).filter(e=>e.kind==='order');
 assert.deepEqual(ev.map(e=>e.note).sort((a,b)=>a.self-b.self),[{self:false,text:''},{self:true,text:HTML}])});
test('後台接線：每個清單、詳情和每個確認視窗都有',()=>{
 const ui=read('checkout-admin-ui.mjs'),ops=read('operations-ui.mjs'),today=read('today-ui.mjs');
 assert.match(ui,/'focus-next'\),noteBox\(order\.customer_note\)\);if\(deadline\).*focus\.append\(money,who/);assert.match(ui,/payDialog\(s,order\.customer_note,/);
 for(const s of ['訂單變成「已完成」。`','逾時會自動取消。`','逾時未付款會自動取消。`','（必填，客人看不到）：`'])assert.ok(ui.includes(s+'+noteForConfirm(order.customer_note)'),s);assert.match(ui,/並進入待交付？`\+noteForConfirm\(note\)/);
 assert.equal(ui.match(/fillNotes\(notes,/g).length,4,'要處理、自助訂單清單、會員頁訂單、總覽等付款');assert.match(ui,/alerts\.stop\(\);notes\.clear\(\)/);assert.match(today,/noteRows\(/);
 assert.match(ops,/noteLine\(o\.customer_note,noteTitle\(isSelf\(o\)\)\)/);assert.match(ops,/noteBox\(record\.customer_note,noteTitle\(isSelf\(record\)\)\)/);
 for(const f of ['admin.html','cloud-admin.html']){assert.match(read(f),/\.customer-note\{[^}]*border-left:6px solid #e0a100;background:#fff3bf/);assert.match(read(f),/\.row-note\{[^}]*overflow-wrap:anywhere;white-space:pre-wrap/);assert.match(read(f),/\.row-note\.is-empty/)}
});
test('orders 回傳的那一列缺 customer_note：保持 undefined 去補讀，不變成「無」；明確的 null 才是沒寫',async()=>{const row=(id,x)=>({id,order_number:id,channel:'website',status:'arrived_for_check',public_subtotal_twd:1,private_adjustments_twd:0,received_amount_twd:1,refund_amount_twd:0,created_at:'2026-12-29T00:00:00Z',...x}),rows=[row('1'),row('2',{customer_note:null}),row('3')],listed=['1','2'].map(id=>({id,code:'WJ-'+id,status:'arrived_for_check',state:'to_deliver',total:1,received:1,created_at:'2026-12-29T00:00:00Z'}));
 const q={select:()=>q,or:()=>q,order:()=>q,range:async()=>({data:rows})},open=createOpenOrders({client:{from:()=>q},rpc:async()=>({orders:listed,counts:{all:2,to_deliver:2}})}),orders=(await open.load()).orders,by=Object.fromEntries(orders.map(o=>[o.id,o.customer_note]));assert.deepEqual(by,{1:undefined,2:'',3:undefined});
 await withDoc(async doc=>{const host=doc.createElement('div'),list=actionRows(orders,()=>{},Date.parse('2026-12-29T01:00:00Z'),createNotes(client([],[],{on:true})));host.append(...list);await new Promise(r=>setTimeout(r));const t=Object.fromEntries(list.map(r=>[r.querySelector('button').dataset.order,r.querySelector('.row-note').textContent]));assert.match(t[1],/讀取失敗/);assert.match(t[2],/：無$/);assert.match(t[3],/讀取失敗/)})});
