// 總覽留下系統自動取消的單，按「知道了」才消失。本機假資料，不連正式資料庫。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {todayQueue,todayAutoCancelled,initTodayUI} from '../today-ui.mjs';import {fakeDocument} from './fake-dom.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
test('總覽的待辦清單仍不列自動取消；自動取消另列，按過知道了的不列',()=>{
 const orders=[
  {id:'1',code:'WJ-1',state:'awaiting',status:'pending_review',payment_method:'bank',created_at:'1',total:300,contact:{line_name:'小明'}},
  {id:'2',code:'WJ-2',state:'auto_cancelled',status:'cancelled',auto_cancelled:true,payment_method:'linepay',created_at:'2',total:300,contact:{line_name:'客人'},cancelled_at:'2027-01-01T10:00:00Z',cancellation_reason:'逾時未付款自動取消'},
  {id:'3',code:'WJ-3',state:'closed',status:'cancelled',payment_method:'bank',created_at:'3',total:80},
  {id:'4',code:'WJ-4',state:'auto_cancelled',status:'cancelled',auto_cancelled:true,payment_method:'p8591',created_at:'4',total:500,contact:{line_name:'阿華'},cancelled_at:'2027-01-01T11:00:00Z'}];
 assert.deepEqual(todayQueue({orders}).map(o=>o.code),['WJ-1']);
 const rows=todayAutoCancelled({orders});
 assert.deepEqual(rows.map(o=>[o.code,o.total,o.name,o.method]),[['WJ-4',500,'阿華','8591'],['WJ-2',300,'客人','LINE Pay']]);
 assert.match(rows[1].reason,/沒有付款回報/);assert.equal(rows[1].cancelled_at,'2027-01-01T10:00:00Z');assert.equal(rows[1].stored,'逾時未付款自動取消');
 assert.match(rows[0].reason,/逾時未付款/);
 assert.deepEqual(todayAutoCancelled({orders},['2']).map(o=>o.code),['WJ-4']);
});
test('總覽畫出自動取消的單號、金額、客人、時間、原因，知道了會送出並在重讀後消失',async()=>{
 const doc=fakeDocument(['todayWorkspace']),had=Object.getOwnPropertyDescriptor(globalThis,'document');globalThis.document=doc;
 const order={id:'ord-1',code:'WJ-0101-RRV9',state:'auto_cancelled',status:'cancelled',auto_cancelled:true,payment_method:'linepay',created_at:'2027-01-01T08:00:00Z',total:300,contact:{line_name:'客人'},cancelled_at:'2027-01-01T10:07:00Z',cancellation_reason:'逾時未付款自動取消'};
 let dismissed=[],calls=[];
 const client={rpc:async(fn,args)=>{calls.push([fn,args.p_action,args.p_payload]);
  if(fn==='admin_business_query')return {data:{summary:{},tasks:{}}};
  if(args.p_action==='auto_cancel_dismissals')return {data:{ids:dismissed}};
  if(args.p_action==='dismiss_auto_cancel'){dismissed=[args.p_payload.id];return {data:{id:args.p_payload.id,dismissed:true}}}
  return {data:{}}},from:()=>({select:()=>({in:async()=>({data:[{id:order.id,cancelled_at:order.cancelled_at,cancellation_reason:order.cancellation_reason}]})})})};
 try{const ui=initTodayUI({client,run:f=>f(),openOrder(){},loadList:async()=>({counts:{auto_cancelled:1},orders:dismissed.length?[]:[order]})});
  const box=doc.getElementById('todayWorkspace');await ui.load();
  assert.match(box.textContent,/系統自動取消/);assert.match(box.textContent,/WJ-0101-RRV9/);assert.match(box.textContent,/NT\$ 300/);assert.match(box.textContent,/客人/);assert.match(box.textContent,/取消時間 01\/01 18:07/);assert.match(box.textContent,/沒有付款回報/);
  const ok=box.querySelector('button[data-dismiss]');assert.equal(ok.textContent,'知道了');await ok.onclick();
  assert.ok(calls.some(c=>c[1]==='dismiss_auto_cancel'&&c[2].id==='ord-1'));assert.doesNotMatch(box.textContent,/WJ-0101-RRV9/);assert.match(box.textContent,/沒有還沒看過的系統自動取消/);
 }finally{if(had)Object.defineProperty(globalThis,'document',had);else delete globalThis.document}
});
test('資料庫：只有自動取消能按知道了，重讀仍記得，回復後訂單還在',async()=>{
 const db=new PGlite();await db.exec(await read('tests/checkout-fixture.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 await db.exec(await read('supabase/review/overview-auto-cancel-dismiss.sql'));await db.exec(await read('supabase/review/overview-auto-cancel-dismiss.sql'));
 const q=async(s,a=[])=>(await db.query(s,a)).rows;
 await q("select set_config('request.jwt.claim.sub',$1,false)",[OWNER]);
 const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
 await q("insert into orders(id,status,public_subtotal_twd,public_code,cancelled_at,cancellation_reason) values($1,'cancelled',300,'WJ-AUTO',now(),'逾時未付款自動取消'),($2,'cancelled',80,'WJ-HAND',now(),'店主取消')",[id,other]);
 await q("insert into app_settings(key,value) values($1,$2),($3,$4)",['checkout_order:'+id,JSON.stringify({auto_cancelled:true,active:false,payment_method:'linepay',contact:{line_name:'客人'}}),'checkout_order:'+other,JSON.stringify({active:false,payment_method:'bank'})]);
 const admin=async(a,p={})=>(await q('select private.admin_checkout($1,$2::jsonb) d',[a,JSON.stringify(p)]))[0].d;
 assert.deepEqual((await admin('auto_cancel_dismissals')).ids,[]);
 await assert.rejects(()=>admin('dismiss_auto_cancel',{id:other}),/Not an auto-cancelled order/);
 assert.equal((await admin('dismiss_auto_cancel',{id})).dismissed,true);
 assert.equal((await admin('dismiss_auto_cancel',{id})).dismissed,true);
 assert.deepEqual((await admin('auto_cancel_dismissals')).ids,[id]);
 assert.equal((await q('select status::text s,cancellation_reason r from orders where id=$1',[id]))[0].s,'cancelled');
 assert.equal((await q("select count(*)::int n from audit_logs where action='checkout_auto_cancel_dismissed'"))[0].n,1);
 await db.exec("select set_config('request.jwt.claim.sub','',false)");
 await assert.rejects(()=>admin('auto_cancel_dismissals'),/permission|privilege|42501/i);
 await db.exec(await read('supabase/review/overview-auto-cancel-dismiss-rollback.sql'));
 assert.equal((await q("select to_regclass('private.admin_auto_cancel_dismissals') is null x"))[0].x,true);
 assert.equal((await q('select public_code from orders where id=$1',[id]))[0].public_code,'WJ-AUTO');
 await db.close();
});
test('後台樣式兩邊相同，知道了按鈕至少 44px',async()=>{
 const a=await read('admin.html'),b=await read('cloud-admin.html');assert.equal(a,b);assert.match(a,/\.today-auto-actions button\{min-height:44px/);
});
