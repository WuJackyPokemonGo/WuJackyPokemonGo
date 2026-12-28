// Discord 通知沒收到回應：記「送達未確認」，重送時標「可能重複」。全部在本機，不連 Discord、不連資料庫。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile,mkdtemp,cp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {execFileSync} from 'node:child_process';import {PGlite} from '@electric-sql/pglite';
const root=new URL('../',import.meta.url),read=f=>readFile(new URL(f,root),'utf8');
const [maint,patch,back,ui]=await Promise.all(['supabase/production/maintenance.sql','supabase/review/notification-unconfirmed.sql','supabase/review/notification-unconfirmed-rollback.sql','finance-ui.mjs'].map(read));
const TOKEN='a'.repeat(64),HOOK='https://discord.com/api/webhooks/1/fake';
const fn=name=>{const a=maint.indexOf('create or replace function private.'+name+'(');return maint.slice(a,maint.indexOf('end $$;',a)+7)},table=n=>/.*/.exec(maint.slice(maint.indexOf('create table if not exists private.'+n+'(')))[0];
async function shop(){const db=new PGlite();await db.exec(`create schema private;create schema vault;create schema auth;create function auth.uid() returns uuid language sql as $$select gen_random_uuid()$$;create function private.is_store_admin() returns boolean language sql as $$select true$$;
 create table vault.secrets(id uuid,name text);create table vault.decrypted_secrets(name text,decrypted_secret text);insert into vault.decrypted_secrets values('wj_maintenance_token','${TOKEN}'),('wj_discord_webhook','${HOOK}');create table private.app_saved_backups(created_at timestamptz);create table public.app_settings(key text primary key,value jsonb,updated_at timestamptz default now());insert into public.app_settings(key,value) values('jobs','{"discord_enabled":true}');create function private.prepare_daily_jobs() returns void language sql as $$select$$;`);
 for(const t of ['backup_runs','notification_outbox'])await db.exec(table(t));for(const f of ['maintenance_work','admin_job_control'])await db.exec(fn(f));
 const q=async(s,a=[])=>(await db.query(s,a)).rows,work=async(a,p={})=>(await q('select private.maintenance_work($1,$2,$3::jsonb) d',[TOKEN,a,JSON.stringify(p)]))[0].d;
 return {db,q,work,add:k=>q('insert into private.notification_outbox(dedupe_key,payload) values($1,$2)',[k,JSON.stringify({type:'checkout_new_order',code:k})]),due:()=>q("update private.notification_outbox set next_attempt_at=now(),lease_until=case when lease_until is null then null else now()-interval '1 second' end"),
  rows:()=>q('select dedupe_key k,attempts::int n,last_status s,delivered_at is not null done from private.notification_outbox order by id'),status:async()=>(await q("select private.admin_job_control('status') d"))[0].d,defs:async()=>q("select proname,pg_get_functiondef(oid) d from pg_proc where proname in('maintenance_work','admin_job_control') order by 1")}}
const client=s=>({rpc:async(_n,a)=>({data:await s.work(a.p_action,a.p_payload)}),storage:{from:()=>({})}});
// 兩份 store-maintenance 套上修補檔後各跑一次
const dir=await mkdtemp(path.join(tmpdir(),'wj-notice-'));test.after(()=>rm(dir,{recursive:true,force:true}));
for(const d of ['production/store-maintenance','functions/store-maintenance','functions/_shared'])await cp(new URL('supabase/'+d,root),path.join(dir,'supabase',d),{recursive:true}).catch(()=>{});
const file=new URL('supabase/review/notification-unconfirmed-worker.patch',root).pathname,git=(...a)=>execFileSync('git',['apply',...a,file],{cwd:dir,env:{...process.env,GIT_CEILING_DIRECTORIES:path.dirname(dir)}});
const kinds=['production','functions'],before=Object.fromEntries(await Promise.all(kinds.map(async k=>[k,await import(new URL(`supabase/${k}/store-maintenance/worker.mjs`,root))])));git();
const after=Object.fromEntries(await Promise.all(kinds.map(async k=>[k,await import(path.join(dir,`supabase/${k}/store-maintenance/worker.mjs`))])));
const timeout=()=>{throw new DOMException('timed out','TimeoutError')},reply=s=>()=>new Response(null,{status:s});
async function send(worker,s,answer){const sent=[];await worker.runMaintenance({client:client(s),token:TOKEN,fetchImpl:async(_u,o)=>{sent.push(JSON.parse(o.body).content);return answer()}});return sent}
for(const k of kinds)test(`${k}：逾時記送達未確認，重送標可能重複，成功後不再送`,async()=>{const s=await shop();await s.db.exec(patch);await s.add('WJ-1');
 const [a]=await send(after[k],s,timeout);assert.doesNotMatch(a,/可能重複/);assert.deepEqual(await s.rows(),[{k:'WJ-1',n:1,s:'unconfirmed',done:false}]);assert.equal((await s.status()).unconfirmed_notifications,1);
 assert.deepEqual(await send(after[k],s,timeout),[],'30 分鐘內不重送');await s.due();
 const [b]=await send(after[k],s,reply(500));assert.match(b,/^【可能重複】/);assert.equal(/通知 #\d+/.exec(b)[0],/通知 #\d+/.exec(a)[0],'編號相同');assert.deepEqual((await s.rows())[0].s,'unconfirmed http_500','後來收到錯誤碼，也不能抹掉第一次可能已送達');
 await s.due();const [c]=await send(after[k],s,reply(204));assert.match(c,/^【可能重複】/);assert.deepEqual((await s.rows())[0],{k:'WJ-1',n:3,s:'delivered',done:true});assert.equal((await s.status()).unconfirmed_notifications,0);await s.due();assert.deepEqual(await send(after[k],s,reply(204)),[]);await s.db.close()});
test('明確的錯誤碼不標可能重複；領走後沒有回報結果的要標；三次都沒回應仍列在失敗裡',async()=>{const s=await shop();await s.db.exec(patch);await s.add('WJ-1');
 await send(after.production,s,reply(429));await s.due();assert.doesNotMatch((await send(after.production,s,reply(500)))[0],/可能重複/);assert.equal((await s.rows())[0].s,'http_500');
 await s.add('WJ-2');await s.q("update private.notification_outbox set delivered_at=now() where dedupe_key='WJ-1'");assert.equal((await s.work('claim')).notifications[0].maybe_sent,false);await s.due();
 for(let i=0;i<3;i++){const [t]=await send(after.production,s,timeout);assert.match(t,/^【可能重複】/);await s.due()}
 const st=await s.status();assert.equal(st.failed_notifications,1);assert.equal(st.unconfirmed_notifications,1);assert.equal(st.pending_notifications,0);await s.db.close()});
test('新舊互相搭配都能用：舊程式配新 SQL、新程式配舊 SQL',async()=>{
 const a=await shop();await a.db.exec(patch);await a.add('WJ-1');await send(before.production,a,timeout);assert.equal((await a.rows())[0].s,'unconfirmed');await a.due();assert.equal((await send(before.production,a,reply(204))).length,1);assert.equal((await a.rows())[0].done,true);await a.db.close();
 const b=await shop();await b.add('WJ-1');await send(after.production,b,timeout);assert.equal((await b.rows())[0].s,'unconfirmed');await b.db.exec(patch);await b.due();assert.match((await send(after.production,b,reply(204)))[0],/^【可能重複】/);await b.db.close();
 const c=await shop();await c.add('WJ-1');await send(before.production,c,timeout);assert.equal((await c.rows())[0].s,'network_unknown');await c.db.exec(patch);assert.equal((await c.status()).unconfirmed_notifications,1,'套用前就沒收到回應的也算');await c.db.close()});
test('SQL 可重跑、可完整退回；函式和 repo 版本不同就中止，什麼都不改；先設等鎖上限',async()=>{const s=await shop(),was=await s.defs();await s.db.exec(back);assert.deepEqual(await s.defs(),was,'沒套用過：不改');
 await s.db.exec(patch);const now=await s.defs();assert.notDeepEqual(now,was);await s.db.exec(patch);assert.deepEqual(await s.defs(),now);await s.add('WJ-1');await send(after.production,s,timeout);
 await s.db.exec(back);assert.deepEqual(await s.defs(),was);assert.equal((await s.rows())[0].s,'network_unknown');await s.db.exec(back);assert.deepEqual(await s.defs(),was);
 await s.db.exec(was.find(f=>f.proname==='admin_job_control').d.replace("'pending_notifications',","'pending',"));const other=await s.defs();await assert.rejects(()=>s.db.exec(patch),/anchor 4 not found/);await s.db.exec('rollback');assert.deepEqual(await s.defs(),other);
 for(const f of [patch,back])assert.match(f.replace(/^--.*\n/gm,''),/^begin;\nset local lock_timeout='5s';/);await s.db.close()});
test('修補檔可以退回；repo 裡的 store-maintenance 沒有被改；舊資料庫沒有這個數字時後台和以前一樣',async()=>{git('-R');for(const k of kinds){const f=`supabase/${k}/store-maintenance/worker.mjs`;assert.equal(await readFile(path.join(dir,f),'utf8'),await read(f));assert.match(await read(f),/network_unknown/)}
 assert.match(ui,/j\.unconfirmed_notifications\?`其中送達未確認/)});
