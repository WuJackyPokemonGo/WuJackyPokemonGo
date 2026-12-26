// 後台每天操作（12/26）：不會漏看訂單、不會被錯誤的訊息誤導。畫面操作另見 scripts/admin-flow-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {nextStep,refundDone,actionQueue} from '../order-focus.mjs';import {ownerStatus} from '../checkout-service.mjs';import {todayQueue} from '../today-ui.mjs';
import {createAlerts,createReminders} from '../order-alerts.mjs';import {guardForm} from '../admin-message.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),base={status:'refund_pending',total:350,received:350,payment_method:'bank'};
test('退款已退完：叫人標記已退款，不再叫人記錄退款；只退一部分寫還差多少',()=>{
 assert.match(nextStep({...base,refunded:350}),/標記為已退款/);assert.doesNotMatch(nextStep({...base,refunded:350}),/記錄退款/);assert.match(nextStep({...base,refunded:100}),/還有 NT\$ 250 沒退/);assert.match(nextStep({...base,refunded:0}),/請記錄退款/);
 assert.equal(refundDone({...base,received:0,refunded:0}),false,'沒收過錢不算退完');
});
test('同一張單只有一種狀態說法：總覽兩個清單都用 ownerStatus',()=>{
 const o=x=>({id:'1',code:'A',status:'pending_review',received:0,total:350,payment_method:'bank',created_at:'2026-12-20T00:00:00Z',...x});
 for(const x of [o({payment_reported:true,state:'reported'}),o({payment_method:'p8591',p8591:{region:'hk'},state:'awaiting_store'}),o({payment_method:'payme',overseas:{},state:'awaiting_contact'}),o({status:'arrived_for_check',received:350,state:'to_deliver'}),o({status:'awaiting_payment',received:300,state:'other'})]){
  const label=ownerStatus(x).label;assert.equal(actionQueue([x])[0].label,label);assert.equal(todayQueue({orders:[x]})[0].label,label);assert.notEqual(label,'處理中')}
});
test('輪詢發現件數有變就通知更新清單；第一次只記基準、沒變不通知；到點時分得出哪些是剛到的',async()=>{
 const timers=[],doc={title:'後台',hidden:false,addEventListener(){}};let now=0,list={counts:{all:1,reported:1},orders:[]},changed=0;const due=[];const store={v:{},getItem(k){return this.v[k]??null},setItem(k,v){this.v[k]=v}};
 const a=createAlerts({fetchList:async()=>list,reminders:createReminders(store),sound:{play(){}},doc,now:()=>now,timers:{setTimeout:(f,ms)=>timers.push({f,at:now+ms}),clearTimeout(){}},onChange:()=>changed++,onDue:(all,fresh)=>due.push([all.length,fresh.length])});
 const poll=async()=>{now+=180e3;const t=timers.splice(0);for(const x of t)if(x.at<=now)await x.f()};
 a.start();await poll();assert.equal(changed,0);await poll();assert.equal(changed,0,'沒變');list={counts:{all:1,reported:0,auto_cancelled:1},orders:[]};await poll();assert.equal(changed,1,'沒有新訂單、但有單離開清單也要更新');
 a.remind('x','WJ-1','1h');now+=3601e3;a.checkReminders();assert.deepEqual(due.at(-1),[1,1]);a.checkReminders();assert.deepEqual(due.at(-1),[1,0],'同一則不會一直塞進視窗');a.stop();
});
test('關閉視窗前：改過才問；取消就不關；儲存後重設就不問',()=>{
 const field={type:'text',value:'舊'},form={querySelectorAll:()=>[field]},dialog={};let answer=false,asked=0;const g=guardForm(dialog,form,()=>{asked++;return answer});
 assert.ok(g.ok());assert.equal(asked,0);field.value='新';assert.equal(g.ok(),false);let stopped=0;dialog.oncancel({target:dialog,preventDefault:()=>stopped++});assert.equal(stopped,1,'按 Esc 也擋');dialog.oncancel({target:field,preventDefault:()=>stopped++});assert.equal(stopped,1);answer=true;assert.ok(g.ok());answer=false;g.reset();assert.ok(g.ok());
});
test('接線：逾時改中文且不叫人直接重按；背景更新不搶鎖；失敗時不會叫人重按已成功的動作；說明文字用「確認收款」',()=>{
 const admin=read('cloud-admin.mjs'),ui=read('checkout-admin-ui.mjs');
 assert.match(admin,/if\(uncertain\(error\)\)return '[^']*請先重新開啟訂單確認，再決定要不要重按/);assert.match(admin,/if\(locked\)\{todayWaiting=true;return\}/);assert.doesNotMatch(admin,/run\(\(\)=>todayUI\.load\(\{members:false\}\)\)/);
 assert.match(ui,/畫面更新失敗，請重新開啟訂單確認，不要重按/);assert.doesNotMatch(ui,/登錄實際收款/);assert.equal(read('admin.html'),read('cloud-admin.html'));
});
