// 訂單進度：每一種訂單狀態都用真正的 renderOrder 畫出來，文字、圖示、讀屏標記要和實際狀態一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {page} from './checkout-page-harness.mjs';

const T0=Date.parse('2026-12-22T04:00:00Z'),past=new Date(T0-6e4).toISOString(),later=new Date(T0+3e6).toISOString();
const rep={payment_reported:true},paid={...rep,received:100};
// [名稱, 訂單欄位, 中文, 英文]；✓ 已完成、● 目前、○ 未開始、✕ 已停止
const CASES=[
 ['未付款',{},'✓訂單成立 ●待回報付款 ○待確認收款 ○待交貨','✓Placed ●Report pending ○Confirm pending ○Delivery pending'],
 ['付款期限已過、仍可回報',{hold_until:past,pay_closed:true},'✓訂單成立 ●待回報付款 ○待確認收款 ○待交貨','✓Placed ●Report pending ○Confirm pending ○Delivery pending'],
 ['已回報',rep,'✓訂單成立 ✓已回報付款 ●待確認收款 ○待交貨','✓Placed ✓Payment reported ●Confirm pending ○Delivery pending'],
 ['收到部分款項、沒回報過',{received:40},'✓訂單成立 ✓已收到部分款項 ●待確認收款 ○待交貨','✓Placed ✓Partly paid ●Confirm pending ○Delivery pending'],
 ['已確認收款',{...paid,status:'arrived_for_check'},'✓訂單成立 ✓已回報付款 ✓已確認收款 ●待交貨','✓Placed ✓Payment reported ✓Payment confirmed ●Delivery pending'],
 ['已核款處理中',{...paid,status:'paid_awaiting_purchase'},'✓訂單成立 ✓已回報付款 ✓已確認收款 ●待交貨','✓Placed ✓Payment reported ✓Payment confirmed ●Delivery pending'],
 ['店家直接核款、沒回報過',{received:100,status:'ordered_from_supplier'},'✓訂單成立 ✓已付款 ✓已確認收款 ●待交貨','✓Placed ✓Paid ✓Payment confirmed ●Delivery pending'],
 ['已交貨',{...paid,status:'completed'},'✓訂單成立 ✓已回報付款 ✓已確認收款 ✓已交貨','✓Placed ✓Payment reported ✓Payment confirmed ✓Delivered'],
 ['逾期',{expired:true},'✓訂單成立 ✕付款期限已過','✓Placed ✕Deadline passed'],
 ['逾期自動取消',{status:'cancelled',auto_cancelled:true},'✓訂單成立 ✕已自動取消','✓Placed ✕Cancelled automatically'],
 ['取消',{status:'cancelled'},'✓訂單成立 ✕已取消','✓Placed ✕Cancelled'],
 ['回報後取消',{...rep,status:'cancelled'},'✓訂單成立 ✓已回報付款 ✕已取消','✓Placed ✓Payment reported ✕Cancelled'],
 ['退款處理中',{...paid,status:'refund_pending'},'✓訂單成立 ✓已回報付款 ✓已確認收款 ✕退款處理中','✓Placed ✓Payment reported ✓Payment confirmed ✕Refund in progress'],
 ['已退款',{...paid,status:'refunded'},'✓訂單成立 ✓已回報付款 ✓已確認收款 ✕已退款','✓Placed ✓Payment reported ✓Payment confirmed ✕Refunded'],
 ['8591 待開賣場',{payment_method:'p8591',p8591:{}},'✓訂單成立 ●待開賣場 ○待付款 ○待交貨','✓Placed ●Listing pending ○Payment pending ○Delivery pending'],
 ['8591 已開賣場',{payment_method:'p8591',p8591:{store_until:later}},'✓訂單成立 ✓已開賣場 ●待付款 ○待交貨','✓Placed ✓Listing opened ●Payment pending ○Delivery pending'],
 ['海外待報價',{payment_method:'wise',overseas:{}},'✓訂單成立 ●待聯繫報價 ○待確認收款 ○待交貨','✓Placed ●Quote pending ○Confirm pending ○Delivery pending'],
 ['海外已報價',{payment_method:'wise',overseas:{contacted_at:past}},'✓訂單成立 ✓已聯繫報價 ●待確認收款 ○待交貨','✓Placed ✓Contacted ●Confirm pending ○Delivery pending']];
const items=p=>p.$('orderSteps').children;
// 可回報時，目前步驟的內容包在 li 裡的按鈕中。
const inside=li=>li.children[0].className==='step-go'?li.children[0].children:li.children;
const drawn=p=>items(p).map(li=>(inside(li)[0].textContent||'○')+inside(li)[2].textContent).join(' ');
const STATE={zh:{'✓':'已完成：','●':'目前步驟：','○':'尚未開始：','✕':'已停止：'},en:{'✓':'Completed: ','●':'Current step: ','○':'Not started: ','✕':'Stopped: '}};

for(const [name,order,zh,en] of CASES)for(const lang of ['zh','en'])test(`${name} ${lang}`,async()=>{
 const p=await page({lang,order}),want=lang==='zh'?zh:en;
 assert.equal(drawn(p),want);
 for(const li of items(p)){const [dot,state]=inside(li),icon=dot.textContent||'○';
  assert.equal(dot.attrs['aria-hidden'],'true');assert.equal(li.attrs.role,undefined);assert.equal(state.textContent,STATE[lang][icon]);
  assert.equal(li.attrs['aria-current'],icon==='●'?'step':undefined)}
 assert.equal(p.$('orderSteps').attrs['aria-label'],lang==='zh'?'訂單進度':'Order progress');
 // 「已…」一定打勾，「待…」一定不打勾；停止的訂單沒有「待…」
 if(lang==='zh')for(const s of want.split(' ')){if(/^.待/.test(s))assert.match(s,/^[●○]/)}
 assert.equal(p.$('orderStopped').hidden,!want.includes('✕'));
});

test('the steps move on by themselves: deadline passes, then a report is found',async()=>{
 const p=await page();p.server.lookup='down';
 p.time.now=T0+66e5+1000;await p.pass(1);assert.equal(drawn(p),'✓訂單成立 ✕付款期限已過');
 const q=await page();await q.fill();q.server.report='lost';q.send();await q.pass(1);
 assert.equal(drawn(q),'✓訂單成立 ✓已回報付款 ●待確認收款 ○待交貨');
});

test('step text colours reach 4.5:1 on the card background',()=>{
 const css=readFileSync(new URL('../checkout.css',import.meta.url),'utf8').split('\n').filter(l=>l.includes('.order-steps')).join('\n');
 const lum=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
 const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((m,n)=>n-m);return (x+.05)/(y+.05)};
 const text=[...css.matchAll(/(?:^|[;{])color:(#[0-9a-f]{6})/g)].map(m=>m[1]).filter(c=>c!=='#ffffff');
 assert.ok(text.length>=5);for(const c of text)assert.ok(ratio(c,'#ffffff')>=4.5,`${c} ${ratio(c,'#ffffff').toFixed(2)}`);
 assert.doesNotMatch(css,/#999|color:#8a8f86}/);
});
