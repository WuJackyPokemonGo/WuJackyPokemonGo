// 2027-01-02：客人回報「只要點擊選擇檔案就會刷新頁面」，付款截圖傳不上去。
// 鎖住：選檔造成頁面進背景再回來時，不要整頁遮住；真的重載也要復原訂單與已填資料。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {page,settle,ID} from './checkout-page-harness.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const clickProof=p=>{for(const type of ['pointerdown','click'])for(const fn of p.$('proofInput').on[type]||[])fn()};

test('付款截圖入口只有結帳頁這一處，選檔欄在回報表單內，送出鈕標明 submit',()=>{
 for(const f of ['checkout.html','checkout-review.html']){
  const html=read(f);
  assert.match(html,/id="paymentForm"/);
  assert.match(html,/id="proofInput"[^>]*type="file"/);
  assert.match(html,/<button id="report" type="submit"/);
  assert.match(html,/也可以直接把截圖傳到官方 LINE @WuJacky/);
  assert.equal((html.match(/type="file"/g)||[]).length,1,f);
 }
 assert.doesNotMatch(read('account.html'),/type="file"/);
});

test('選檔後頁面進背景再回來：訂單和回報表單留在畫面上，不會整頁被遮住',async()=>{
 const p=await page();
 await p.fill();
 const before=p.values();
 clickProof(p);
 p.show('hidden');
 p.show('visible');
 await settle();
 assert.equal(p.$('result').hidden,false);
 assert.equal(p.gate.hidden,true);
 assert.equal(p.form,true);
 assert.equal(p.values(),before);
});

test('沒有在選檔時回到前景：仍先遮住再重查，避免用過期付款資訊',async()=>{
 const p=await page();
 p.server.held=[];
 p.show('hidden');
 p.show('visible');
 await settle();
 assert.equal(p.$('result').hidden,true);
 assert.equal(p.gate.hidden,false);
 p.server.held.shift()();
 await settle();
 assert.equal(p.form,true);
});

test('訪客重新載入後，用這個分頁留下的訂單與已填金額回到回報表單',async()=>{
 const first=await page();
 first.$('paymentForm').amount.value='100';
 first.$('paymentForm').last_five.value='12345';
 await first.$('proofInput').onchange({target:{files:[{type:'image/png',name:'a.png'}],value:''}});
 await settle();
 clickProof(first);
 await settle();
 const saved=JSON.parse(first.session.getItem('wj_report_draft_v1'));
 assert.equal(saved.id,ID);
 assert.equal(saved.amount,'100');
 assert.equal(saved.last_five,'12345');
 assert.equal(saved.picking,true);
 const view=JSON.parse(first.session.getItem('wj_checkout_view_v1'));
 assert.equal(view.id,ID);
 const again=await page({session:first.session,wanted:false});
 await settle();
 assert.equal(again.form,true);
 assert.equal(again.$('paymentForm').amount.value,'100');
 assert.equal(again.$('paymentForm').last_five.value,'12345');
 assert.ok(again.$('proofList').children.length>=1||/也可以直接把截圖傳到官方 LINE @WuJacky/.test(again.$('proofStatus').textContent));
});

test('縮小截圖時先限制長邊，而且不用 FileReader 讀原圖',()=>{
 const js=read('checkout.mjs');
 assert.match(js,/createImageBitmap\(file,\{resizeWidth:MAX_EDGE/);
 assert.doesNotMatch(js,/new FileReader|FileReader\(/);
 assert.match(js,/quietProofResume/);
 assert.match(js,/wj_report_draft_v1/);
 assert.match(js,/DRAFT_TTL=2\*60\*60\*1000/);
 assert.match(js,/MAX_DRAFT_CHARS=1500000/);
});

const draftKeys=session=>['wj_report_draft_v1','wj_checkout_view_v1','wj_checkout_code_v1'].map(k=>session.getItem(k));

test('付款回報成功後清掉這筆訂單的草稿、查詢碼與截圖',async()=>{
 const p=await page();
 await p.fill();
 await settle();
 assert.ok(p.session.getItem('wj_report_draft_v1'));
 assert.ok(p.session.getItem('wj_checkout_view_v1'));
 p.send();
 await settle();
 assert.equal(p.reported,true);
 assert.deepEqual(draftKeys(p.session),[null,null,null]);
});

test('訂單已取消、已付款或過期時清掉草稿',async()=>{
 for(const patch of [{status:'cancelled'},{received:100},{expired:true}]){
  const first=await page();
  await first.fill();
  await settle();
  const session=first.session;
  assert.ok(session.getItem('wj_report_draft_v1'));
  const again=await page({session,wanted:false,order:patch});
  await settle();
  assert.equal(again.form,false,JSON.stringify(patch));
  assert.equal(session.getItem('wj_report_draft_v1'),null,JSON.stringify(patch));
  assert.equal(session.getItem('wj_checkout_view_v1'),null,JSON.stringify(patch));
 }
});

test('草稿超過 2 小時就不還原並刪除',async()=>{
 const first=await page();
 first.$('paymentForm').amount.value='100';
 first.$('paymentForm').last_five.value='12345';
 await first.$('proofInput').onchange({target:{files:[{type:'image/png',name:'a.png'}],value:''}});
 await settle();
 const draft=JSON.parse(first.session.getItem('wj_report_draft_v1'));
 const view=JSON.parse(first.session.getItem('wj_checkout_view_v1'));
 draft.at=Date.parse('2026-12-22T04:00:00Z')-3*60*60*1000;
 view.at=draft.at;
 first.session.setItem('wj_report_draft_v1',JSON.stringify(draft));
 first.session.setItem('wj_checkout_view_v1',JSON.stringify(view));
 const again=await page({session:first.session,wanted:false});
 await settle();
 assert.equal(first.session.getItem('wj_report_draft_v1'),null);
 assert.notEqual(JSON.parse(first.session.getItem('wj_checkout_view_v1')||'{}').at,draft.at);
 assert.notEqual(again.$('paymentForm').amount.value,'100');
 assert.equal(again.$('proofList').children.length,0);
});

test('截圖草稿超過容量上限時只省略截圖，不報錯',async()=>{
 const p=await page({proofBytes:1200000});
 p.$('paymentForm').amount.value='100';
 p.$('paymentForm').last_five.value='12345';
 await p.$('proofInput').onchange({target:{files:[{type:'image/png',name:'a.png'}],value:''}});
 await settle();
 const draft=JSON.parse(p.session.getItem('wj_report_draft_v1'));
 assert.equal(draft.amount,'100');
 assert.deepEqual(draft.proofs,[]);
 assert.equal(p.$('proofList').children.length,1);
});
