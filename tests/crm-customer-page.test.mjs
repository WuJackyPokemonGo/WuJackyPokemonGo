import test from 'node:test';import assert from 'node:assert/strict';
import {buildRoster} from '../customers-service.mjs';
import {crmRows} from '../crm-ui.mjs';
import {customerTimeline,summaryOf} from '../customer-page.mjs';
import {crmCsv,maskSensitive,CRM_CSV_HEAD} from '../crm-export.mjs';
// C3 single customer page and C6 CRM export. All names, messages and numbers are made up.
const T=(d,h='12:00')=>`2026-${d}T${h}:00+08:00`;
const profiles=[{id:'c1',alias:'假客人甲',other_aliases:['甲甲'],contacts:[{platform:'LINE',handle:'line-secret-id'}],do_not_market:false},
 {id:'c2',alias:'假客人乙',other_aliases:['小美'],contacts:[{platform:'IG',handle:'ig-handle-x'}],do_not_market:true},
 {id:'c3',alias:'假客人丙',other_aliases:['小美'],contacts:[],do_not_market:false}];
const orders=[
 {id:'o-paid-001',customer_alias:'假客人甲',status:'completed',public_subtotal_twd:800,private_adjustments_twd:0,refund_amount_twd:0,received_at:T('11-20'),created_at:T('11-19'),completed_at:T('11-22'),order_items:[{product_name_snapshot:'耿鬼',quantity:1}]},
 {id:'o-wait-002',customer_alias:'甲甲',status:'pending_review',public_subtotal_twd:500,private_adjustments_twd:0,refund_amount_twd:0,created_at:T('11-28')},
 {id:'o-amb-003',customer_alias:'小美',status:'completed',public_subtotal_twd:300,private_adjustments_twd:0,refund_amount_twd:0,received_at:T('11-10'),created_at:T('11-10')}];
const history=[{id:'h1',customer_alias:'假客人甲',purchased_on:'2026-10-05',purchased_time:'',item_text:'皮卡丘',amount_twd:900,channel:'Threads'},
 {id:'h2',customer_alias:'假客人甲',purchased_on:'2026-09-01',purchased_time:'',item_text:'超夢',amount_twd:1500,channel:'Threads'}];
const deals=[
 {id:'d-acc',customer_id:'c1',occurred_at:T('08-15'),items:[{text:'呱呱泡蛙',qty:2}],qty:2,amount_twd:900,refund_twd:0,status:'accepted',evidence:{amount_basis:'店主報單價×2',amount_excerpt:'一隻450'}},
 {id:'d-dup',customer_id:'c1',occurred_at:T('10-05','20:00'),items:[{text:'皮卡丘',qty:1}],qty:1,amount_twd:900,refund_twd:0,status:'accepted',evidence:{amount_basis:'依交付品項對應報價：皮卡丘 900'}},
 {id:'d-sug',customer_id:'c1',occurred_at:T('11-25'),items:[{text:'耿鬼',qty:1}],qty:1,amount_twd:500,refund_twd:0,status:'suggested',evidence:{amount_basis:'依交付品項對應報價：耿鬼 500',amount_excerpt:'耿鬼 500'}},
 {id:'d-ref',customer_id:'c1',occurred_at:T('07-01'),items:[{text:'快龍',qty:1}],qty:1,amount_twd:700,refund_twd:700,status:'accepted',evidence:{}}];
const identities=[{id:'i1',customer_id:'c1',platform:'threads',external_key:'k1',display_name:'假客人甲',last_seen_at:T('11-30')},{id:'i2',customer_id:'c2',platform:'threads',external_key:'k2',display_name:'假客人乙',last_seen_at:T('11-29')},{id:'i3',customer_id:'c3',platform:'threads',external_key:'k3',display_name:'假客人丙',last_seen_at:T('11-28')}];
const inquiries=[{customer_id:'c1',occurred_at:T('11-24'),category:'price',terms:['耿鬼'],excerpt:'耿鬼多少'},{customer_id:'c1',occurred_at:T('08-10'),category:'stock',terms:['呱呱泡蛙'],excerpt:'還有嗎'}];
const cases=[{id:'k-q',customer_id:'c1',opened_at:T('11-24'),last_at:T('11-24','13:00'),status:'quote_lapsed',items:['皮卡丘'],excerpt:'皮卡丘 900',evidence:{}},
 {id:'k-p',customer_id:'c1',opened_at:T('11-24'),last_at:T('11-25'),status:'done',items:['耿鬼'],excerpt:'已匯',evidence:{paid_ms:Date.parse(T('11-24','20:00')),delivered_ms:[Date.parse(T('11-25'))]}}];

test('C3 consistency: 客人名單, the customer page and the CRM card show the same count and total',()=>{
 const roster=buildRoster({orders,history,profiles,deals,today:'2026-12-01'});const a=roster.find(c=>c.profileId==='c1');
 // paid order 800 + history 900 + history 1500 + accepted deal 900 (08-15); the 10-05 Threads deal is the same purchase as h1 → once; fully refunded deal → not counted; suggested → not counted
 assert.equal(a.count,4);assert.equal(a.total,800+900+1500+900);
 assert.ok(a.purchases.find(p=>p.id==='h1').alsoThreads==='d-dup','same day, same amount: counted once');
 assert.deepEqual(roster.pending.map(p=>[p.id,p.candidates.sort()]),[['o-amb-003',['假客人丙','假客人乙']]],'a name two customers share is 待確認, counted for nobody');
 assert.equal(roster.find(c=>c.profileId==='c2').count,0);assert.equal(roster.find(c=>c.profileId==='c3').count,0);
 const rows=crmRows({identities,tags:[],inquiries,cases,deals,orders,profiles,roster});const card=rows.find(r=>r.customer_id==='c1');
 assert.equal(card.features.dealCount,a.count);assert.equal(card.features.total,a.total);assert.equal(card.features.regular,true);
 assert.deepEqual(summaryOf(card.roster),{count:a.count,total:a.total,lastDate:a.lastDate,daysSince:a.daysSince,items:a.items});
 assert.equal(a.lastDate,'2026-11-20');assert.equal(a.daysSince,11);
});

test('C3 timeline: inquiries, quotes, payment, orders and deliveries, newest first; what does not count is marked',()=>{
 const roster=buildRoster({orders,history,profiles,deals,today:'2026-12-01'});const a=roster.find(c=>c.profileId==='c1');
 const card=crmRows({identities,tags:[],inquiries,cases,deals,orders,profiles,roster}).find(r=>r.customer_id==='c1');
 const ev=customerTimeline({entry:a,crm:card});
 assert.deepEqual([...new Set(ev.map(e=>e.kind))].sort(),['delivery','inquiry','order','payment','quote']);
 assert.ok(ev.every((e,i)=>i===0||ev[i-1].at>=e.at),'newest first');
 const t=k=>ev.filter(e=>e.kind===k).map(e=>e.title+'｜'+e.detail);
 assert.ok(t('inquiry').some(x=>x.includes('問價：耿鬼')));
 assert.ok(t('quote').some(x=>x.includes('報價後客人未回：皮卡丘')));assert.ok(t('quote').some(x=>x.includes('耿鬼 500')));
 assert.ok(t('payment').some(x=>x.includes('客人說已付款')));
 assert.ok(t('order').some(x=>x.includes('網站訂單')&&x.includes('NT$800')));assert.ok(t('order').some(x=>x.includes('歷史購買：皮卡丘')&&x.includes('只算一次')));
 assert.ok(t('delivery').some(x=>x.includes('交貨：耿鬼')&&x.includes('未計入')),'suggested deal shows, not counted');
 assert.ok(t('delivery').some(x=>x.includes('網站訂單 o-paid-0 已完成交貨')));
 const waiting=ev.find(e=>e.title.includes('o-wait-0'));assert.equal(waiting.counted,false);assert.match(waiting.detail,/待確認.*未計入/);
 assert.deepEqual(customerTimeline({entry:null,crm:null}),[],'empty customer: empty timeline');
});

test('C6 export: 勿發廣告 excluded by default or included and marked; passwords, accounts, phones and e-mails masked; no contact handles',()=>{
 const roster=buildRoster({orders,history,profiles,deals,today:'2026-12-01'});
 const rows=crmRows({identities:identities.map(i=>i.customer_id==='c3'?{...i,display_name:'0912345678'}:i),tags:[],inquiries,cases,deals,orders,profiles,roster});
 rows.find(r=>r.customer_id==='c1').narrative='常買背景款。帳號：\nwjcat\n密碼：\n4821。電話 0912-345-678，e-mail a.b@test.invalid，line id: secretline，匯款 700 帳號 12345678901';
 rows.find(r=>r.customer_id==='c3').summary='=HYPERLINK("http://x")';
 let {csv,count,excluded}=crmCsv(rows);
 assert.equal(count,2);assert.equal(excluded,1);assert.ok(!csv.includes('假客人乙'),'do-not-market customer left out');
 ({csv,count,excluded}=crmCsv(rows,{includeDoNotMarket:true}));
 assert.equal(count,3);assert.equal(excluded,0);
 const lines=csv.replace(/^﻿/,'').split('\r\n');assert.equal(lines[0],CRM_CSV_HEAD.join(','));
 const b=lines.find(l=>l.startsWith('假客人乙'));assert.equal(b.split(',')[2],'是','marked');
 for(const secret of ['wjcat','4821','0912-345-678','0912345678','a.b@test.invalid','secretline','12345678901','line-secret-id','ig-handle-x'])assert.ok(!csv.includes(secret),'leaked: '+secret);
 assert.ok(csv.includes('常買背景款'),'ordinary words stay');assert.ok(csv.includes("'=HYPERLINK"),'formula guard');
 const a=lines.find(l=>l.startsWith('假客人甲'));assert.match(a,/,4,4100,/,'count and total match 客人名單');
 assert.equal(maskSensitive('耿鬼 2026/12/01 買 1200'),'耿鬼 2026/12/01 買 1200','dates and prices stay');
});
