// 逾時取消和「客人剛好送出付款回報」同時發生：用真的多連線 PostgreSQL 驗證（PGlite 只有一條連線，驗不到）。
// 只在本機暫存目錄開一個資料庫、假資料，跑完刪掉；不連任何遠端。需要 PostgreSQL 16 的 initdb、postgres、psql。
// Usage: node scripts/checkout-race-check.mjs；PG_BIN=<目錄> 可指定安裝位置；用 root 執行時會改用 postgres 使用者。
import {spawn,execFileSync} from 'node:child_process';import {mkdtempSync,readFileSync,rmSync,chmodSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
const BIN=process.env.PG_BIN||'/usr/lib/postgresql/16/bin',root=new URL('../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8'),dir=mkdtempSync(join(tmpdir(),'wj-race-')),wait=ms=>new Promise(r=>setTimeout(r,ms));
const asRoot=process.getuid?.()===0,sh=(cmd,args,o={})=>asRoot?['runuser',['-u','postgres','--',cmd,...args],o]:[cmd,args,o];if(asRoot){execFileSync('chown',['postgres',dir]);chmodSync(dir,0o755)}
execFileSync(...sh(join(BIN,'initdb'),['-D',join(dir,'data'),'-U','postgres','-A','trust','-E','UTF8','--no-sync'],{stdio:'ignore'}));
const server=spawn(...sh(join(BIN,'postgres'),['-D',join(dir,'data'),'-k',dir,'-c','listen_addresses=','-c','fsync=off'],{stdio:'ignore'}));
// 一條連線＝一個 psql。每句後面印記號，才知道那句做完了。
function session(){const p=spawn('psql',['-h',dir,'-U','postgres','-d','postgres','-XqAt','-v','VERBOSITY=terse'],{stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
 const run=async sql=>{const mark='--done-'+randomUUID(),at=out.length,e0=err.length;p.stdin.write(sql.trimEnd()+(sql.trimEnd().endsWith(';')?'':';')+`\n\\echo ${mark}\n`);const t=Date.now();while(!out.includes(mark,at)){if(Date.now()-t>30000)throw Error('逾時：'+sql.slice(0,80));await wait(20)}await wait(30);const bad=err.slice(e0).split('\n').filter(l=>/ERROR|FATAL/.test(l));return {rows:out.slice(at,out.indexOf(mark,at)).trim().split('\n').filter(Boolean),error:bad.join('\n')}};
 const ok=async sql=>{const r=await run(sql);assert.equal(r.error,'',r.error);return r.rows};return {run,ok,one:async s=>(await ok(s))[0],end:()=>p.stdin.end('\\q\n')}}
const lit=v=>"'"+(typeof v==='string'?v:JSON.stringify(v)).replaceAll("'","''")+"'";
let n=0,bad=0;const step=async(name,f)=>{n++;try{await f();console.log('PASS',name)}catch(e){bad++;console.log('FAIL',name,'-',e.message.split('\n').slice(0,6).join(' | '))}};
try{
 for(let i=0;;i++){try{execFileSync('psql',['-h',dir,'-U','postgres','-d','postgres','-XqAtc','select 1'],{stdio:'ignore'});break}catch(e){if(i>50)throw e;await wait(200)}}
 const main=session();await main.ok('set client_min_messages=error');
 for(const f of ['tests/checkout-fixture.sql','supabase/review/self-checkout.sql','supabase/review/checkout-notify-isolation.sql','supabase/review/checkout-safety-f1-f3-f4-f5.sql'])await main.ok(read(f));
 await main.ok("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 const cfg=JSON.parse(await main.one("select private.admin_checkout('settings','{}')"));
 await main.ok(`select private.admin_checkout('save_settings',${lit({version:cfg.version,config:{...cfg.config,enabled:true,allow_guest_checkout:true,discord_notify:true,max_unpaid_per_buyer:5,turnstile_site_key:'test_public_key_12345',payment_methods:{...cfg.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}})})`);
 const pid=randomUUID();await main.ok(`insert into products(id,sku,name_zh) values('${pid}','T1','測試商品');insert into inventory_balances values('${pid}',500,now());insert into inventory_valuations values('${pid}',10);`);
 // 取消時停在指定的鎖上，才能精準安排先後
 await main.ok(`create function public.t_pause() returns trigger language plpgsql as $$begin if new.status='cancelled' and current_setting('t.pause',true)='on' then perform pg_advisory_xact_lock(777);end if;return new;end$$;create trigger t_pause before update on public.orders for each row execute function public.t_pause();`);
 const secret='a'.repeat(64),ver=cfg.config.terms_version;
 const place=async id=>main.ok(`select private.self_checkout('create',${lit({request_id:id,line_id:'x',line_name:'買家',email:id.slice(0,8)+'@example.test',fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:ver,items:[{id:pid,qty:1,expected_price:80}]})},'${secret}')`);
 const until=(id,expr)=>main.ok(`update app_settings set value=value||jsonb_build_object('report_grace_minutes',0,'hold_until',(${expr})::text) where key='checkout_order:${id}'`);
 const statusOf=id=>main.one(`select status from orders where id='${id}'`);
 const ids=k=>Array.from({length:k},(_,i)=>`${String(i).padStart(8,'0')}-${randomUUID().slice(9)}`);
 const reset=()=>main.ok("delete from app_settings where key like 'checkout_order:%';update orders set status='cancelled'");
 // 迴圈一次先抓 10 筆，所以放 14 筆，讓最後一筆在暫停之後才輪到
 for(const fixed of [false,true])await step(fixed?'客人回報晚一步寫完：逾時取消會重讀，訂單保留、回報還在':'對照（拿掉修正）：同樣的時間差會把已回報的訂單取消',async()=>{
  await reset();await main.ok(`select private.checkout_expire_each(${fixed})`);
  const list=ids(14),target=list.at(-1);for(const id of list)await place(id);
  const path=target+'/'+randomUUID()+'.jpg';await main.ok(`insert into storage.objects(bucket_id,name) values('payment-proofs','${path}')`);
  await until(target,"clock_timestamp()+interval '3 seconds'");
  const buyer=session(),job=session(),gate=session();await gate.ok('begin;select pg_advisory_xact_lock(777)');
  // 期限內回報，交易先不提交
  await buyer.ok('begin');assert.equal(await buyer.one(`select (private.self_checkout('report',${lit({id:target,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}})},'${secret}'))->>'payment_reported'`),'true');
  for(const id of list.slice(0,-1))await until(id,"now()-interval '1 hour'");await wait(3300);
  // 排程開始跑，停在第一筆；這時客人的回報寫完；排程再繼續
  await job.ok("set t.pause='on'");const run=job.one('select private.checkout_expire_due()');await wait(600);await buyer.ok('commit');await gate.ok('commit');const count=Number(await run);
  assert.equal(await main.one(`select value ? 'payment_report' from app_settings where key='checkout_order:${target}'`),'t');
  if(fixed){assert.equal(await statusOf(target),'pending_review');assert.equal(count,13)}else{assert.equal(await statusOf(target),'cancelled');assert.equal(count,14)}
  for(const s of [buyer,job,gate])s.end()});
 await step('兩個排程同時跑：每筆只取消一次',async()=>{await reset();const list=ids(30);for(const id of list)await place(id);for(const id of list)await until(id,"now()-interval '1 hour'");const a=session(),b=session();
  const r=await Promise.all([a,b].map(s=>s.one('select private.checkout_expire_due()')));assert.equal(Number(r[0])+Number(r[1]),30);assert.equal(await main.one(`select count(*) from audit_logs where action='checkout_auto_cancelled' and entity_id in(${list.map(lit)})`),'30');a.end();b.end()});
 await step('訂單設定正被別人改：這輪跳過、不卡住，下一輪再取消',async()=>{await reset();const [id]=ids(1);await place(id);await until(id,"now()-interval '1 hour'");const other=session();await other.ok(`begin;select 1 from app_settings where key='checkout_order:${id}' for update`);
  const t=Date.now();assert.equal(await main.one('select private.checkout_expire_due()'),'0');assert.ok(Date.now()-t<3000);assert.equal(await statusOf(id),'pending_review');await other.ok('commit');other.end();assert.equal(await main.one('select private.checkout_expire_due()'),'1');assert.equal(await statusOf(id),'cancelled')});
 await step('先取消、回報晚到：回報被擋下，不會變成已取消又已回報',async()=>{await reset();const [id]=ids(1);await place(id);await until(id,"now()-interval '1 hour'");await main.ok('select private.checkout_expire_due()');const path=id+'/'+randomUUID()+'.jpg';await main.ok(`insert into storage.objects(bucket_id,name) values('payment-proofs','${path}')`);
  const r=await main.run(`select private.self_checkout('report',${lit({id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}})},'${secret}')`);assert.match(r.error,/expired or closed/);assert.equal(await main.one(`select value ? 'payment_report' from app_settings where key='checkout_order:${id}'`),'f')});
 main.end();
}finally{if(asRoot)execFileSync('runuser',['-u','postgres','--',join(BIN,'pg_ctl'),'-D',join(dir,'data'),'-m','immediate','stop'],{stdio:'ignore'});else server.kill('SIGQUIT');await wait(500);rmSync(dir,{recursive:true,force:true})}
console.log(`${n-bad}/${n} passed`);process.exit(bad?1:0);
