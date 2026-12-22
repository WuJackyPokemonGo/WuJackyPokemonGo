// 付款回報送出中（伺服器還沒回應）：一按送出就收起付款資訊，直到有明確結果。
// 使用真正的 checkout.mjs 與 renderOrder，做法見 checkout-page-harness.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import {page,settle} from './checkout-page-harness.mjs';

const WAIT={zh:/付款回報送出中，請勿再次付款/,en:/Sending your payment report\. Please do not pay again/};
const notice=p=>p.gate.children[0].textContent;
const release=async p=>{while(p.server.held?.length){p.server.held.shift()();await settle()}};
// 等待中：收款帳號、金額、倒數、表單、頁首付款提示都不在畫面上，也沒有可按的重新查詢
function covered(p,lang='zh'){
 assert(!p.gate.hidden&&!p.account&&!p.form,'payment details are covered');
 assert.equal(p.$('result').hidden,true);assert.equal(p.$('message').hidden,true);
 assert.match(notice(p),WAIT[lang]);assert.equal(p.retry.hidden,true);
}
async function sending(mode,o={}){const p=await page(o);await p.fill();p.server.report=mode;p.server.held=[];p.send();await settle();return p}

for(const method of ['bank','linepay','cardless','cardless2'])for(const lang of ['zh','en'])test(`${method} ${lang}: covered from the moment the report is sent, even though the server already has it`,async()=>{
 const p=await page({method,lang});await p.fill();p.server.report='ok';p.server.held=[];
 p.send();covered(p,lang);await settle();covered(p,lang);assert.equal(p.server.reported,true);
 await p.pass(59);covered(p,lang);assert.equal(p.lookups(),0);
 await release(p);assert(p.gate.hidden&&p.reported&&!p.account&&!p.form);assert.equal(p.reports().length,1);
});

test('a quick success goes straight to reported',async()=>{
 const p=await page();await p.fill();p.send();covered(p);await settle();assert(p.gate.hidden&&p.reported&&!p.form);assert.equal(p.lookups(),0);
});

for(const lang of ['zh','en'])test(`clear refusal ${lang}: the form returns with the reason and everything the buyer entered`,async()=>{
 const p=await page({lang});await p.fill();const before=p.values();p.server.report='report_time_future';p.server.held=[];p.send();await settle();covered(p,lang);
 p.time.now+=3*60000;await release(p);assert(p.gate.hidden&&p.account&&p.form);assert.equal(p.values(),before);
 assert.equal(p.$('reportStatus').hidden,false);assert.match(p.$('reportStatus').textContent,lang==='zh'?/付款時間不能晚於現在/:/cannot be in the future/);assert.equal(p.lookups(),0);
 // 之後重畫（例如切換語言）也不能把付款時間改成現在
 p.$('language').value=lang;p.$('language').onchange();assert.equal(p.values(),before);
});

test('local field errors never cover the page or send anything',async()=>{
 const p=await page();p.send();await settle();assert(p.gate.hidden&&p.account&&p.form);assert.equal(p.reports().length,0);
});

test('timeout after 60 seconds: stays covered, rechecks, and returns the form only when no report was received',async t=>{
 const p=await page(),timers=[];t.mock.method(AbortSignal,'timeout',ms=>{const c=new AbortController();timers.push({ms,c});return c.signal});
 await p.fill();const before=p.values();p.server.report='hang';p.send();await settle();covered(p);
 const report=timers.find(x=>x.ms===60000);assert(report);p.server.held=[];
 report.c.abort(new DOMException('timeout','TimeoutError'));await settle();
 assert.equal(p.lookups(),1);assert(!p.gate.hidden&&!p.account&&!p.form);
 await release(p);assert(p.gate.hidden&&p.form);assert.equal(p.values(),before);
});

for(const mode of ['ok','lost','dropped','report_time_future'])test(`leaving, returning and reconnecting while sending (${mode}) never shows payment details`,async()=>{
 const p=await sending(mode);
 for(const act of [()=>p.show('hidden'),()=>p.show('visible'),()=>p.win.fire('focus'),()=>p.win.fire('pageshow',{persisted:true}),()=>p.win.fire('online'),()=>p.pass(130)]){await act();await settle();covered(p)}
 assert.equal(p.lookups(),0);p.send();await settle();assert.equal(p.reports().length,1);
 await release(p);assert(p.gate.hidden);
 const done=mode==='ok'||mode==='lost';assert.equal(p.reported,done);assert.equal(p.form,!done);assert.equal(p.reports().length,1);
});

test('payment deadline passes while sending: still covered',async()=>{
 const p=await sending('ok');await p.pass(1);p.time.now+=3.1e6;await p.pass(3);covered(p);await release(p);assert(p.reported);
});

test('changing the language while covered keeps the same step',async()=>{
 const p=await sending('ok');p.$('language').value='en';p.$('language').onchange();covered(p,'en');await release(p);assert(p.reported);
 const q=await page();q.server.held=[];q.win.fire('focus');await settle();q.$('language').value='en';q.$('language').onchange();
 assert.match(notice(q),/Checking your order/);assert.equal(q.retry.hidden,true);
});

for(const lang of ['zh','en'])test(`first failed recheck ${lang}: one line of warning and copy buttons pause; the next success clears it`,async()=>{
 const p=await page({lang}),note=()=>p.made.find(e=>e.id==='staleNote'),copies=()=>p.$('payInfo').querySelectorAll('.copy');
 assert(copies().length>0&&copies().every(b=>!b.disabled));assert.equal(note()?.hidden??true,true);
 p.server.lookup='down';await p.pass(62);assert(p.account&&p.gate.hidden);assert.equal(note().hidden,false);
 assert.match(note().textContent,lang==='zh'?/訂單狀態暫時無法確認，已付款請勿再付/:/cannot confirm your order status right now\. If you already paid, do not pay again/i);assert(copies().every(b=>b.disabled));
 p.$('language').onchange();assert(copies().every(b=>b.disabled),'still paused after a redraw');
 p.server.lookup='ok';await p.pass(16);assert.equal(note().hidden,true);assert(copies().length>0&&copies().every(b=>!b.disabled));
 p.server.lookup='down';await p.pass(80);assert(!p.gate.hidden&&!p.account,'two in a row still cover everything');
});
