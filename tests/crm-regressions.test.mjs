import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {parseThreadsExport,maskText} from '../crm-threads-import.mjs';
import {crmRows} from '../crm-ui.mjs';
import {assignOrders,customerFeatures} from '../crm-features.mjs';
// Regression tests for three CRM bugs, plus the tier-A run on fake data. Every name, message and
// credential below is made up; no real customer list or private message is used.
const read=f=>readFile(new URL(f,import.meta.url),'utf8');
const meta=s=>String.fromCharCode(...new TextEncoder().encode(s));
const OWNER='J. Shop',DAY=86400000,NOW=Date.parse('2026-11-30T12:00:00Z');
const conv=(slug,other,msgs)=>[`your_activity/messages/inbox/${slug}/message_1.json`,JSON.stringify({participants:[{name:meta(other)},{name:meta(OWNER)}],title:meta(other),
 messages:msgs.map(([who,days,content,extra])=>({sender_name:meta(who==='o'?OWNER:other),timestamp_ms:NOW-days*DAY,content:content&&meta(content),...extra}))})];
const PAYINFO='行號391 帳號 1234567890 麻煩提供轉帳截圖 感謝';
const products=[{id:'11111111-1111-4111-8111-111111111111',name:'耿鬼-寶可夢之夜',name_en:'Gengar',aliases:['耿鬼']},{id:'22222222-2222-4222-8222-222222222222',name:'皮卡丘-倫敦',name_en:'Pikachu',aliases:['皮卡丘']}];
const ids=(n,cid,name)=>({id:'i'+n,customer_id:cid,platform:'threads',external_key:'k'+n,display_name:name,last_seen_at:'2026-11-01'});

test('regression a — same name: each website order counts for at most one customer; ambiguous names are listed as 待確認',()=>{
 const profiles=[{id:'c1',alias:'Amy'},{id:'c2',alias:'amy '},{id:'c3',alias:'Bob'},{id:'c4',alias:'Cat'},{id:'c5',alias:'Dan',other_aliases:['cat']},{id:'c6',alias:'Eve',other_aliases:['小美']},{id:'c7',alias:'Fay',other_aliases:['小美']}];
 const order=(id,alias,amt)=>({id,customer_alias:alias,status:'completed',public_subtotal_twd:amt,received_amount_twd:amt,refund_amount_twd:0,completed_at:'2026-10-01'});
 const orders=[order('o1','Amy',500),order('o2','AMY',300),order('o3','bob',300),order('o4','Cat',200),order('o5','小美',100),order('o6','Nobody',900)];
 const {byCustomer,pending}=assignOrders(orders,profiles);
 const assigned=[...byCustomer.values()].flat().map(o=>o.id);
 assert.equal(new Set(assigned).size,assigned.length,'no order is given to two customers');
 assert.deepEqual([...byCustomer.entries()].map(([k,v])=>[k,v.map(o=>o.id)]).sort(),[['c3',['o3']],['c4',['o4']]],'Bob and Cat (main name wins over the other customer\'s nickname)');
 assert.deepEqual(pending.map(p=>[p.order.id,p.candidates.sort()]),[['o1',['c1','c2']],['o2',['c1','c2']],['o5',['c6','c7']]],'same name → 待確認 with the possible customers');
 const rows=crmRows({identities:[ids(1,'c1','Amy'),ids(2,'c2','Amy'),ids(3,'c3','Bob')],tags:[],inquiries:[],orders,profiles});
 const f=Object.fromEntries(rows.map(r=>[r.customer_id,r.features.dealCount]));
 assert.deepEqual(f,{c1:0,c2:0,c3:1},'the two Amys get nothing until the name is fixed');
 assert.equal(rows.pendingOrders.length,3);
});

test('regression b — quote chaining: quoted 耿鬼 500 and 皮卡丘 900, only 耿鬼 delivered → 500; unclear amounts are left for a person',()=>{
 const files=new Map([
  conv('two_msgs','Q1',[['c',10,'耿鬼跟皮卡丘多少'],['o',9.9,'耿鬼 500'],['o',9.8,'皮卡丘 900'],['c',9.7,'耿鬼就好'],['o',9.6,PAYINFO],['c',9.5,'已匯'],['o',9,'耿鬼 帳號 qkzzzz11 密碼 qkyyyy22']]),
  conv('one_msg','Q2',[['c',10,'耿鬼 皮卡丘 多少'],['o',9.9,'耿鬼500 皮卡丘900'],['c',9.7,'我要皮卡丘'],['o',9.6,PAYINFO],['c',9.5,'已匯'],['o',9,'皮卡丘 帳號 qkzzzz33 密碼 qkyyyy44']]),
  conv('both','Q3',[['c',10,'耿鬼 皮卡丘 多少'],['o',9.9,'耿鬼500\n皮卡丘900'],['c',9.7,'都要'],['o',9.6,PAYINFO],['c',9.5,'已匯'],['o',9,'耿鬼 帳號 qkzzzz55 密碼 qkyyyy66 皮卡丘 帳號 qkzzzz77 密碼 qkyyyy88']]),
  conv('total','Q4',[['c',10,'耿鬼 皮卡丘 多少'],['o',9.9,'耿鬼500 皮卡丘900'],['o',9.85,'兩隻一起共1300'],['c',9.7,'好'],['o',9.6,PAYINFO],['c',9.5,'已匯'],['o',9,'耿鬼 帳號 qkzzzz99 密碼 qkyyyy00 皮卡丘 帳號 qkzzzzaa 密碼 qkyyyybb']]),
  conv('unclear','Q5',[['c',10,'耿鬼 皮卡丘 多少'],['o',9.9,'耿鬼 500'],['o',9.8,'皮卡丘 900'],['c',9.7,'好'],['o',9.6,PAYINFO],['c',9.5,'已匯'],['o',9,'帳號 qkzzzzcc 密碼 qkyyyydd']]),
  conv('paid_says','Q6',[['c',10,'耿鬼 皮卡丘 多少'],['o',9.9,'耿鬼 500'],['o',9.8,'皮卡丘 900'],['o',9.6,PAYINFO],['c',9.5,'已匯款 500元'],['o',9,'帳號 qkzzzzee 密碼 qkyyyyff']]),
 ]);
 const {rows}=parseThreadsExport(files,{products,now:NOW});const deal=k=>rows.find(r=>r.external_key.includes(k)).deals[0];
 assert.equal(deal('two_msgs').amount_twd,500);assert.match(deal('two_msgs').evidence.amount_basis,/耿鬼 500/);
 assert.equal(deal('one_msg').amount_twd,900,'same message, only 皮卡丘 delivered');
 assert.equal(deal('both').amount_twd,1400,'both delivered: the two quotes added up');
 assert.equal(deal('total').amount_twd,1300,'a later total price for both wins');
 assert.equal(deal('unclear').amount_twd,null,'delivery does not say which item: left empty');assert.match(deal('unclear').evidence.amount_basis,/請手動填/);
 assert.equal(deal('paid_says').amount_twd,500,'the amount in the payment message comes first');
});

test('regression c — masking: the full import output (fake data) never contains a password on its own line, short English or digits',()=>{
 const SECRETS=['wjcat','4821','qxz','Zq9','hunter2','GengarLover','0912345678','kk','7z'];
 const files=new Map([
  conv('mask_1','M1',[['c',10,'耿鬼多少'],['o',9.9,'耿鬼 500'],['c',9.8,'我要'],['o',9.7,PAYINFO],['c',9.6,'已匯'],
   ['o',9,'耿鬼 帳號：\nwjcat\n密碼：\n4821'],['c',8.9,'帳號登不進 是 wjcat 嗎'],['o',8.8,'帳密如下\nqxz\n7z']]),
  conv('mask_2','M2',[['c',10,'皮卡丘還有嗎'],['o',9.9,PAYINFO],['c',9.8,'轉好了'],['o',9,'皮卡丘 pw: Zq9'],['o',8.9,'password\nhunter2'],['o',8.8,'帳號 GengarLover\n密碼\nkk'],['c',8.7,'我電話 0912345678 有問題打給我']]),
 ]);
 const out=parseThreadsExport(files,{products,now:NOW});const text=JSON.stringify(out);
 assert.ok(out.rows.every(r=>r.cases.length),'tier A: cases, deals and tasks are part of the output');
 for(const s of SECRETS)assert.ok(!text.includes(s),'leaked: '+s);
 for(const s of ['耿鬼 帳號：\nwjcat\n密碼：\n4821','帳密如下\nqxz\n7z','password\nhunter2','帳號 GengarLover\n密碼\nkk'])for(const x of SECRETS)assert.ok(!maskText(s).includes(x),`${x} in ${JSON.stringify(maskText(s))}`);
 assert.equal(maskText('皮卡丘 900 還有嗎'),'皮卡丘 900 還有嗎','ordinary chat (no credentials) keeps prices');
});

test('tier A on fake data: 119 customers get suggestions; historical deals are saved as suggestions only and count for nobody',async()=>{
 const pairs=[];
 for(let i=0;i<119;i++){const n=String(i).padStart(3,'0');
  // half paid then delivered, half paid only (待核款); every tier-A customer has a payment message
  const msgs=[['c',30,'耿鬼多少'],['o',29.9,'耿鬼 500'],['c',29.8,'我要'],['o',29.7,PAYINFO],['c',29.6,'已匯']];
  if(i%2===0)msgs.push(['o',29,`耿鬼 帳號 fk${n}acct 密碼 fk${n}pass`]);
  pairs.push(conv('fake_a_'+n,'假客人A'+n,msgs))}
 for(let i=0;i<40;i++){const n=String(i).padStart(3,'0');pairs.push(conv('fake_b_'+n,'假客人B'+n,[['c',5,'皮卡丘多少'],['o',4.9,'皮卡丘 900']]))}
 const {rows,stats}=parseThreadsExport(new Map(pairs),{products,now:NOW});
 assert.equal(stats.imported,159);assert.equal(stats.suggested_customers,119,'tier A = 119');
 assert.equal(rows.filter(r=>r.cases.length).length,119);assert.equal(rows.filter(r=>r.external_key.includes('fake_b')).every(r=>!r.cases.length&&!r.deals.length),true,'others: no suggestions');
 assert.equal(stats.deals,60);assert.equal(stats.deals_with_amount,60);
 // Into the database (PGlite, same SQL as production plus the review SQL): deals stay "suggested", no orders are created.
 const sql=await Promise.all(['./checkout-fixture.sql','../supabase/production/customer-roster.sql','../supabase/production/customer-contacts.sql','../supabase/production/crm-threads.sql','../supabase/review/crm-features.sql'].map(read));
 const d=new PGlite();for(const s of sql)await d.exec(s);const q=async(s,a=[])=>(await d.query(s,a)).rows;
 const admin=(await q('select user_id from admin_profiles limit 1'))[0].user_id;
 await d.exec(`select set_config('request.jwt.claim.sub','${admin}',false)`);await d.exec('set role authenticated');
 await d.exec('reset role');const orders0=(await q('select count(*)::int n from orders'))[0].n;await d.exec('set role authenticated');
 const batch=(await q("insert into crm_import_batches(source) values('threads') returning id"))[0].id;
 // In parts of 40, like the admin page.
 const r={customers_missing:0,deals_new:0};
 for(let i=0;i<rows.length;i+=40){const part=rows.slice(i,i+40);await q('select admin_crm_import_threads($1,$2)',[batch,JSON.stringify(part)]);
  const sug=part.filter(x=>x.cases.length).map(x=>({external_key:x.external_key,cases:x.cases,deals:x.deals,waits:x.waits}));
  if(sug.length){const res=(await q('select admin_crm_import_suggestions($1,$2) r',[batch,JSON.stringify(sug)]))[0].r;r.customers_missing+=res.customers_missing??0;r.deals_new+=res.deals_new??0}}
 assert.equal(r.customers_missing,0);assert.equal(r.deals_new,60);
 assert.deepEqual(await q('select status,count(*)::int n from crm_deals group by status'),[{status:'suggested',n:60}],'saved as suggestions only');
 await d.exec('reset role');assert.equal((await q('select count(*)::int n from orders'))[0].n,orders0,'no orders created (plan A: kept apart from orders)');
 const deals=await q('select customer_id,status,amount_twd,refund_twd,occurred_at,items from crm_deals');
 const counted=deals.filter(x=>customerFeatures({deals:[x]}).dealCount>0).length;
 assert.equal(counted,0,'nothing counts until the owner accepts it');
 await d.close();
});
