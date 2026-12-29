// 訂單等候提醒單獨先上，和第二波在「折扣、正在結帳、正在逛都已上線」的資料庫上的演練。本機 PGlite 假資料，不連任何資料庫。
// 逐字退回、鎖定在真的 PostgreSQL 16 再驗一次：scripts/pg16-wave2-rehearsal.mjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {prodLike,WAVE2,OWNER} from './prod-like-db.mjs';import {discordText} from '../supabase/production/store-maintenance/worker.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),R='supabase/review/',WAIT='order-wait-reminders',TOKEN='f'.repeat(64);
const hours=(at,h)=>new Date(at.getTime()-h*3600e3).toISOString(),hex=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function shop(){
 const db=new PGlite();for(const [,s] of await prodLike())await db.exec(s);const q=async(s,p=[])=>(await db.query(s,p)).rows,run=async f=>(await db.exec(await read(R+f+'.sql'))).at(-1).rows;
 const as=id=>q("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await as(OWNER);
 const call=fn=>async(a,p={})=>(await q(`select ${fn}($1,$2::jsonb) d`,[a,JSON.stringify(p)]))[0].d,admin=call('private.admin_checkout'),disco=call('private.admin_discounts'),keys={},api=async(a,p={})=>{const key=keys[p.id]??hex(),d=(await q('select private.self_checkout($1,$2::jsonb,$3) d',[a,JSON.stringify(p),key]))[0].d;if(d?.id)keys[d.id]=key;return d};
 const s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,max_unpaid_per_buyer:9,report_grace_minutes:60,discord_notify:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,p8591:{enabled:true,fee_percent:6,min_fee:6},bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 await q("update app_settings set value=value||'{\"discord_enabled\":true}' where key='jobs'");await q("select vault.create_secret('https://discord.com/api/webhooks/1/test','wj_discord_webhook')");await q("update vault.secrets set secret=$1 where name='wj_maintenance_token'",[TOKEN]);
 const pid=(await q("insert into products(sku,name_zh,public_price_twd) values('T','測試',1000) returning id"))[0].id;await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,500) on conflict(product_id) do update set quantity_on_hand=500',[pid]);
 let n=0;const member=async()=>(await q("insert into auth.users(email,raw_user_meta_data) values($1,jsonb_build_object('wj_member','true','line_name','會員')) returning id",[`m${++n}@member.invalid`]))[0].id;
 const buy=over=>api('create',{request_id:crypto.randomUUID(),line_id:'l',line_name:'買家',email:`g${++n}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:1000}],...over});
 const report=async(id,amount=1000)=>{const path=id+'/'+crypto.randomUUID()+'.jpg';await q("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);return api('report',{id,report:{amount,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}})};
 const version=async id=>(await q("select to_jsonb(updated_at)#>>'{}' v from orders where id=$1",[id]))[0].v,act=async(a,id,more={})=>admin(a,{id,version:await version(id),...more});
 const set=(id,o)=>q('update app_settings set value=value||$2::jsonb where key=$1',['checkout_order:'+id,JSON.stringify(o)]),row=async id=>(await q("select o.status::text status,s.value v from orders o join app_settings s on s.key='checkout_order:'||o.id::text where o.id=$1",[id]))[0];
 const wait=async t=>(await q('select private.checkout_wait_reminders($1) n',[t]))[0].n,at=async(day,time)=>(await q("select (((now() at time zone 'Asia/Taipei')::date+$1::int+$2::time) at time zone 'Asia/Taipei') t",[day,time]))[0].t;
 const sent=async()=>q("select dedupe_key k,payload p from private.notification_outbox where payload->>'type' in('checkout_report_waiting','checkout_delivery_waiting') order by id");
 return {db,q,run,as,admin,disco,api,pid,member,buy,report,act,set,row,wait,at,sent}}
const state=async q=>JSON.stringify([
 await q("select p.oid::regprocedure::text n,pg_get_functiondef(p.oid) d,coalesce(p.proacl::text,'') a from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind='f' order by 1"),
 await q("select tgrelid::regclass::text t,pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1,2"),
 await q("select table_schema s,table_name t,column_name c,data_type y from information_schema.columns where table_schema in('public','private') order by 1,2,3"),
 await q('select jobname,schedule,command from cron.job order by 1')]);
// 已上線的三樣＋付款寬限，實際走一次。
async function live(s,when){
 const u=await s.member(),d=crypto.randomUUID();await s.disco('issue',{id:d,user_id:u,kind:'fixed',value:150,expires_at:null,reason:'測試'});const st=async()=>(await s.disco('list',{user_id:u}))[0].state;
 const o=await s.buy({member_user_id:u,discount:{source:'personal',payable:850,id:d}});assert.equal(o.total,850,when+'：折扣後金額');assert.equal(await st(),'used',when);
 await s.set(o.id,{hold_until:hours(new Date(),3)});await s.q('select private.checkout_expire_due()');assert.equal((await s.row(o.id)).status,'cancelled',when+'：寬限過了才取消');assert.equal(await st(),'unused',when+'：逾時取消會還折扣');
 const g=await s.buy({member_user_id:u,discount:{source:'personal',payable:850,id:d}});await s.set(g.id,{hold_until:hours(new Date(),.5)});await s.q('select private.checkout_expire_due()');assert.equal((await s.row(g.id)).status,'pending_review',when+'：寬限內不取消');
 await s.report(g.id,850);await s.q('select private.checkout_expire_due()');assert.equal((await s.act('confirm_payment',g.id)).received,850,when+'：寬限內回報後可收款');assert.equal((await s.act('complete',g.id)).status,'completed',when);
 await s.as(u);await s.q("select public.checkout_presence('form',$1)",[crypto.randomUUID()]);await s.as(OWNER);assert.ok(JSON.stringify((await s.q('select public.admin_active_checkout() d'))[0].d).includes(u),when+'：正在結帳');
 await s.q("select set_config('request.headers',$1,false)",[JSON.stringify({'user-agent':'Mozilla/5.0 iPhone','x-forwarded-for':'10.0.0.9'})]);await s.q("select public.track_store_event('page_view',$1,$2)",[crypto.randomUUID(),crypto.randomUUID()]);assert.ok((await s.q('select public.admin_active_visitors() d'))[0].d.count>=1,when+'：正在逛');
}
test('第二波八支依序套在目前的組成上，再反向退回：每一步折扣、正在結帳、正在逛、付款寬限都正常，退回後逐字相同',async()=>{
 const s=await shop(),before=[];await live(s,'套用前');
 for(const f of WAVE2){before.push(await state(s.q));await s.run(f);await live(s,'套用 '+f)}
 for(let i=WAVE2.length-1;i>=0;i--){await s.run(WAVE2[i]+'-rollback');const now=await state(s.q);if(i>0)assert.equal(now,before[i],WAVE2[i]+' 退回');else assert.deepEqual(JSON.parse(now).map((x,k)=>k===2?x.filter(c=>c.t!=='checkout_failures'):x),JSON.parse(before[0]),'只留下通知隔離的錯誤紀錄表');await live(s,'退回 '+WAVE2[i])}
 await s.db.close()});
test('對照：如果有哪一支用折扣之前的舊版函式蓋掉現在的，上面的檢查會失敗',async()=>{
 const old=new PGlite();for(const [,x] of await prodLike({applied:false}))await old.exec(x);
 for(const f of ['private.self_checkout(text,jsonb,text)','private.track_store_event(text,uuid,uuid,uuid,text)']){const s=await shop();await live(s,'原本');await s.db.exec((await old.query('select pg_get_functiondef($1::regprocedure) d',[f])).rows[0].d);await s.q('delete from private.active_visitors');await assert.rejects(live(s,'被蓋掉'),undefined,f);await s.db.close()}
 await old.close()});
test('等候提醒單獨先上：只多一個函式和一個排程；退回後逐字相同；之後照樣能套其他七支，結果和照順序套一樣',async()=>{
 const s=await shop(),a=await state(s.q),pre=await s.run(WAIT+'-precheck');assert.deepEqual(pre.filter(r=>!r.ok),[]);assert.equal(await state(s.q),a,'預檢不改東西');
 await s.run(WAIT);const [f0,t0,c0,j0]=JSON.parse(a),[f1,t1,c1,j1]=JSON.parse(await state(s.q));assert.deepEqual(f1.filter(x=>x.n!=='private.checkout_wait_reminders(timestamp with time zone)'),f0);assert.equal(f1.length,f0.length+1);assert.deepEqual([t1,c1],[t0,c0]);assert.deepEqual(j1.filter(x=>x.jobname!=='wj-order-wait-reminders'),j0);assert.equal(j1.length,j0.length+1);
 const ver=await s.run(WAIT+'-verify');assert.deepEqual(ver.filter(r=>!r.ok),[]);const marks=rows=>rows.filter(r=>r.item.startsWith('指紋'));assert.equal(marks(pre).length,2);assert.deepEqual(marks(ver),marks(pre));await live(s,'單獨上線');
 await s.run(WAIT+'-rollback');assert.equal(await state(s.q),a);assert.deepEqual(marks(await s.run(WAIT+'-precheck')),marks(pre));
 await s.run(WAIT);for(const f of WAVE2)if(f!==WAIT)await s.run(f);const alone=await state(s.q);await live(s,'其他七支之後');const w=await shop();for(const f of WAVE2)await w.run(f);assert.equal(alone,await state(w.q));
 await s.run(WAIT+'-rollback');await live(s,'只退等候提醒');await s.db.close();await w.db.close()});
test('核對檔抓得到：內容不同、權限沒收、排程被關掉或改時間',async()=>{
 const s=await shop(),bad=async()=>(await s.run(WAIT+'-verify')).filter(r=>!r.ok).map(r=>r.item);assert.equal((await bad()).length,4,'還沒套用');await s.run(WAIT);assert.deepEqual(await bad(),[]);
 await s.db.exec('grant execute on function private.checkout_wait_reminders(timestamptz) to authenticated');assert.deepEqual(await bad(),['訪客和登入會員都不能執行']);await s.run(WAIT);
 await s.q("update cron.job set active=false where jobname='wj-order-wait-reminders'");assert.deepEqual(await bad(),['排程剛好一個、開著、每 30 分鐘']);await s.q("update cron.job set active=true where jobname='wj-order-wait-reminders'");
 await s.db.exec((await read(R+WAIT+'.sql')).replace("interval '12 hours'","interval '13 hours'"));assert.deepEqual(await bad(),['等候提醒的內容和 repo 相同']);await s.db.close()});
test('預檢抓得到：開關關著、沒有頻道、送通知的排程停了',async()=>{
 const s=await shop(),bad=async()=>(await s.run(WAIT+'-precheck')).filter(r=>!r.ok).map(r=>r.item);assert.deepEqual(await bad(),[]);
 await s.q("update app_settings set value=value||'{\"discord_notify\":false}' where key='self_checkout'");await s.q("update app_settings set value=value||'{\"discord_enabled\":false}' where key='jobs'");await s.q("delete from vault.secrets where name='wj_discord_webhook'");await s.q("update cron.job set active=false where jobname='wu-jacky-maintenance'");
 assert.equal((await bad()).length,4);await s.db.close()});
test('條件：回報滿 3 小時、收款滿 12 小時；10:00 前和 22:00 後不送；同一天一則，隔天還沒處理再一則；處理完就停',async()=>{
 const s=await shop();await s.run(WAIT);const noon=await s.at(1,'12:00'),r=await s.buy(),d=await s.buy(),un=await s.buy();await s.report(r.id);await s.report(d.id);await s.act('confirm_payment',d.id);
 const put=(h,k)=>Promise.all([s.set(r.id,{reported_at:hours(noon,h)}),s.set(d.id,{settlement:{at:hours(noon,k)}})]);
 await put(2.99,11.99);assert.equal(await s.wait(noon),0,'還沒到時間');await put(3,12);
 for(const t of ['09:59','22:00','23:30'])assert.equal(await s.wait(await s.at(2,t)),0,t);
 assert.equal(await s.wait(noon),2);assert.equal(await s.wait(await s.at(1,'21:59')),0,'同一天不重複');assert.equal(await s.wait(await s.at(2,'10:00')),2,'隔天 10 點再提醒');
 const codes=(await s.q('select id,public_code c from orders')).reduce((o,x)=>({...o,[x.id]:x.c}),{}),first=(await s.sent()).slice(0,2).map(x=>x.p);assert.deepEqual(first.sort((a,b)=>a.type<b.type?-1:1),[{type:'checkout_delivery_waiting',code:codes[d.id],hours:12},{type:'checkout_report_waiting',code:codes[r.id],hours:3}]);assert.equal((await s.sent()).some(x=>x.p.code===codes[un.id]),false,'沒回報的不提醒');
 assert.match(discordText(first[0]),/待交付提醒 WJ-\d{4}-\w{4}\n收款後已 12 小時/);assert.match(discordText(first[1]),/付款待核對提醒/);
 await s.act('complete',d.id);await s.act('cancel',r.id,{reason:'測試'});assert.equal(await s.wait(await s.at(3,'12:00')),0,'處理完就停');await s.db.close()});
test('上線當下：舊單在第一輪全部排進佇列，每次最多送 10 則；預檢的數量和實際一樣；不在範圍的已收款訂單會列出來',async()=>{
 const s=await shop(),noon=await s.at(1,'12:00'),old=[];for(let i=0;i<13;i++){const o=await s.buy();await s.report(o.id);if(i<12)await s.act('confirm_payment',o.id);old.push(o.id)}
 for(const id of old)await s.set(id,(await s.row(id)).status==='arrived_for_check'?{settlement:{at:hours(new Date(),115)}}:{reported_at:hours(new Date(),30)});
 const lost=await s.buy();await s.q("update orders set status='paid_awaiting_purchase',received_amount_twd=1000 where id=$1",[lost.id]);
 const pre=Object.fromEntries((await s.run(WAIT+'-precheck')).map(r=>[r.item,r.detail]));assert.equal(pre['參考：上線後第一輪會送「待交付」'],'12 則，最久 115 小時');assert.equal(pre['參考：上線後第一輪會送「付款待核對」'],'1 則，最久 30 小時');assert.equal(Object.entries(pre).find(([k])=>k.includes('不在提醒範圍'))[1],'1 筆');
 await s.run(WAIT);assert.equal((await s.sent()).length,0,'套用本身不送');await s.q("update private.notification_outbox set delivered_at=now()");assert.equal(await s.wait(noon),13);
 await s.q("update app_settings set value=value||'{\"backup_enabled\":false,\"report_hour\":23}' where key='jobs'");const work=async(a,p={})=>(await s.q('select private.maintenance_work($1,$2,$3::jsonb) d',[TOKEN,a,JSON.stringify(p)]))[0].d,claims=[];
 for(let i=0;i<3;i++){const c=(await work('claim')).notifications.filter(n=>/_waiting$/.test(n.payload.type));claims.push(c.length);for(const n of c)await work('notification_result',{id:n.id,status:'delivered'})}
 assert.deepEqual(claims,[10,3,0]);await s.db.close()});
test('通知開關關掉就不寫；提醒自己出錯不影響自動取消',async()=>{
 const s=await shop();await s.run(WAIT);const o=await s.buy(),noon=await s.at(1,'12:00');await s.report(o.id);await s.set(o.id,{reported_at:'不是時間'});await assert.rejects(s.wait(noon));
 const late=await s.buy();await s.set(late.id,{hold_until:hours(new Date(),3)});await s.q('select private.checkout_expire_due()');assert.equal((await s.row(late.id)).status,'cancelled');
 await s.set(o.id,{reported_at:hours(noon,9)});await s.q("update app_settings set value=value||'{\"discord_notify\":false}' where key='self_checkout'");assert.equal(await s.wait(noon),0);assert.equal((await s.sent()).length,0);await s.db.close()});
