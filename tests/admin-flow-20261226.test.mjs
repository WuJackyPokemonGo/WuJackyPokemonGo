// 後台每天操作（12/26）：不會漏看訂單、不會被錯誤的訊息誤導。畫面操作另見 scripts/admin-flow-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {nextStep,refundDone,actionQueue} from '../order-focus.mjs';import {ownerStatus} from '../checkout-service.mjs';import {todayQueue} from '../today-ui.mjs';
import {createAlerts,createReminders} from '../order-alerts.mjs';import {guardForm} from '../admin-message.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),source=read,base={status:'refund_pending',total:350,received:350,payment_method:'bank'};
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
 assert.match(admin,/if\(uncertain\(error\)\)return noAnswerText\(requests\)/);assert.match(admin,/global:\{fetch:requests\.fetch\}/);assert.match(admin,/if\(locked\)\{todayWaiting=true;return\}/);assert.doesNotMatch(admin,/run\(\(\)=>todayUI\.load\(\{members:false\}\)\)/);
 assert.match(ui,/畫面更新失敗，請重新開啟訂單確認，不要重按/);assert.doesNotMatch(ui,/登錄實際收款/);assert.equal(read('admin.html'),read('cloud-admin.html'));
});

test('沒收到回應：寫入才說「不確定有沒有成功」；登入、純讀取說沒讀到；寫入成功後讀取失敗，不叫人重按',async()=>{
 const {createRequestState,requestKind,noAnswerText,plainError}=await import('../request-state.mjs');
 const rpc=(n,a)=>['https://x.supabase.co/rest/v1/rpc/'+n,{method:'POST',body:JSON.stringify({p_action:a})}];
 for(const a of [['https://x/rest/v1/orders?select=*'],['https://x/auth/v1/token?grant_type=password',{method:'POST',body:'{}'}],rpc('admin_checkout','list'),rpc('admin_checkout','detail'),rpc('store_admin_status')])assert.equal(requestKind(...a),'read',a[0]);
 for(const a of [rpc('admin_checkout','confirm_payment'),rpc('admin_store_operation','create_purchase'),rpc('admin_adjust_inventory'),rpc('admin_checkout','不認得的動作'),['https://x/storage/v1/object/a',{method:'POST'}]])assert.equal(requestKind(...a),'write',a[0]);
 let next;const s=createRequestState(async()=>next()),read=()=>s.fetch('https://x/rest/v1/orders').catch(()=>{}),write=()=>s.fetch(...rpc('admin_checkout','cancel')).catch(()=>{}),down=()=>{throw new TypeError('Failed to fetch')},ok=()=>({ok:true,status:200});
 s.begin();next=down;await read();assert.match(noAnswerText(s),/資料沒有讀到/);assert.doesNotMatch(noAnswerText(s),/不確定/);
 s.begin();await write();await read();assert.match(noAnswerText(s),/不確定剛才有沒有成功/);
 s.begin();next=ok;await write();next=()=>({ok:false,status:503});await read();assert.match(noAnswerText(s),/已完成，但畫面沒有更新.*不要重按/);
 s.begin();assert.match(noAnswerText(s),/不確定/,'說不準時當成可能已成功');
 assert.equal(plainError({message:'請填寫金額'}),'請填寫金額');const t=plainError({message:'Order is closed',code:'23514'});assert.match(t,/錯誤碼 23514/);assert.doesNotMatch(t,/Order/);assert.doesNotMatch(plainError(Error('boom')),/boom|錯誤碼/);
 assert.match(source('cloud-admin.mjs'),/Stock is reserved by checkout orders'\)\)return '這件商品有庫存已被自助訂單保留/);
});
test('收款其實先前已成功：寫明先前記的金額、這次沒有更改；一樣的金額不多話',async()=>{
 const {paidBefore}=await import('../checkout-admin-ui.mjs');
 assert.equal(paidBefore({received:350},{received:350,gap:0,kind:null},{received:350,total:350}),'');assert.equal(paidBefore({received:347,diff_kind:'fee'},{received:347,gap:3,kind:'fee'},{received:350,total:350}),'');
 assert.match(paidBefore({received:347,diff_kind:'discount'},{received:350,gap:0},{}),/先前已記錄收款 NT\$ 350，這次沒有更改/);
 assert.match(paidBefore({received:347,diff_kind:'fee'},{received:347,gap:3,kind:'discount'},{}),/NT\$ 347（差額記為折讓 NT\$ 3）/,'金額一樣、差額種類不同也要說');
 for(const none of [null,undefined])assert.equal(paidBefore({received:347,diff_kind:'fee'},none),'已收款，但無法確認記錄的金額，請核對收款紀錄。');
 assert.equal(paidBefore({received:350},null,{received:350,total:350}),'這張單先前已用收款紀錄收足 NT$ 350，這次沒有更改。','讀到了、已收足');assert.match(paidBefore({received:350},null,{received:100,total:350}),/無法確認/);
});
test('連按 Esc 被瀏覽器強制關閉：關了再問，不要關就原樣打開；沒改過就不問',()=>{
 const field={type:'text',value:'舊'},form={querySelectorAll:()=>[field]};let shown=0,closed=0,stopped=0,asked=0,answer=false;const dialog={showModal:()=>shown++,close:()=>closed++};guardForm(dialog,form,()=>{asked++;return answer});
 const cancel=()=>dialog.oncancel({target:dialog,cancelable:false,preventDefault(){}}),close=()=>dialog.onclose({target:dialog,stopImmediatePropagation:()=>stopped++});
 cancel();close();assert.deepEqual([asked,shown],[0,0]);field.value='新';cancel();close();assert.deepEqual([asked,shown,stopped],[1,1,1]);close();assert.equal(asked,1,'程式自己關不問');
 answer=true;cancel();close();assert.deepEqual([asked,shown],[2,1]);let blocked=0;dialog.onkeydown({key:'Escape',preventDefault:()=>blocked++});assert.deepEqual([blocked,closed],[1,1]);dialog.onkeydown({key:'Escape',isComposing:true,preventDefault:()=>blocked++});assert.equal(blocked,1,'選字中的 Esc 不管');
});
test('送出中按 Esc 一律擋下、不詢問；送完恢復原本的詢問',()=>{
 const field={type:'text',value:'舊'},form={querySelectorAll:()=>[field]},dialog={shown:0,showModal(){this.shown++},close(){}};let sending=true,asked=0;const g=guardForm(dialog,form,()=>{asked++;return true},()=>sending),key=()=>{let stopped=0;dialog.onkeydown({key:'Escape',preventDefault:()=>stopped++});return stopped};
 assert.equal(g.ok(),false);assert.equal(key(),1);field.value='新';assert.equal(key(),1);assert.equal(asked,0);
 dialog.oncancel({target:dialog,cancelable:false});dialog.onclose({target:dialog,stopImmediatePropagation(){}});assert.equal(dialog.shown,1,'被瀏覽器強制關掉也會打開');assert.equal(asked,0);
 sending=false;assert.equal(g.ok(),true);assert.equal(asked,1);
});
