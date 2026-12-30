// 本機假資料庫，組成照目前正式站的紀錄：自助下單、收退款與報表、匿名統計、通知佇列，再加上已套用的折扣、正在結帳、正在逛。
// 給 PGlite 測試和 scripts/pg16-wave2-rehearsal.mjs 共用。cron、vault、net 是替身；正式庫實際內容沒有比對過。
import {readFile} from 'node:fs/promises';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),R='supabase/review/',P='supabase/production/';
const cut=(t,a,b)=>{const i=t.indexOf(a);if(i<0)throw Error('找不到 '+a);return t.slice(i,t.indexOf(b,i)+b.length)};
export const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const CRON=`create schema cron;create table cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text,active boolean not null default true);
 create function cron.schedule(n text,s text,c text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values(n,s,c) on conflict(jobname) do update set schedule=s,command=c returning jobid$$;
 create function cron.unschedule(i bigint) returns boolean language sql as $$with d as(delete from cron.job where jobid=i returning 1) select exists(select 1 from d)$$;
 insert into pg_extension(oid,extname,extowner,extnamespace,extrelocatable,extversion) values(99999,'pg_cron',10,(select oid from pg_namespace where nspname='cron'),false,'1');`;
const STANDINS=`create schema vault;create table vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text);create view vault.decrypted_secrets as select id,name,secret decrypted_secret from vault.secrets;
 create function vault.create_secret(s text,n text,d text default '') returns uuid language sql as $$insert into vault.secrets(name,secret) values(n,s) returning id$$;
 create function vault.update_secret(i uuid,s text) returns void language sql as $$update vault.secrets set secret=s where id=i$$;
 create schema net;create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$select 1::bigint$$;
 create table private.app_saved_backups(actor_user_id uuid,label text,document jsonb,created_at timestamptz default now());
 create function private.system_backup_document() returns jsonb language sql as $$select '{}'::jsonb$$;`;
export const APPLIED=['discounts','active-checkout','active-visitors'];
// 依序執行的 [名稱, SQL]。applied:false 時停在折扣之前。
export async function prodLike({applied=true}={}){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const fin=await read(P+'finance.sql'),rep=await read(P+'reporting.sql');
 const maintenance=(await read(P+'maintenance.sql')).replace(/^create extension.*$/gm,'');
 const out=[['Supabase 替身',fx.slice(a,b)+'alter table auth.users add column last_sign_in_at timestamptz;'+CRON],['staging-base',await read(R+'staging-base.sql')],
  ['補欄位','alter table public.audit_logs add column if not exists created_at timestamptz not null default now();'+STANDINS],
  ['self-checkout',await read(R+'self-checkout.sql')],['staging-admin-orders',await read(R+'staging-admin-orders.sql')],
  ['收退款和報表的表',`create table private.store_operation_requests(request_id uuid primary key,actor_user_id uuid,action text,payload jsonb,result jsonb,created_at timestamptz default now());
   alter table public.order_payments add column if not exists actor_user_id uuid,add column if not exists legacy boolean not null default false,add column if not exists void_reason text not null default '';
   alter table public.inventory_movements add column if not exists created_at timestamptz not null default now();create table public.expenses(id uuid,amount_twd int,voided_at timestamptz,spent_at date);alter table public.audit_logs add column if not exists request_id uuid;`],
  ['finance',['money_value','sync_order_money','admin_store_operation'].map(f=>cut(fin,'create or replace function private.'+f+'(','end $$;')).join('\n')],
  ['reporting','set check_function_bodies=off;'+['category_sales','business_report'].map(f=>cut(rep,'create or replace function private.'+f+'(','end $$;')).join('\n')+'set check_function_bodies=on;'],
  ['analytics',await read(P+'analytics.sql')],['maintenance',maintenance],['checkout-cron',"select cron.schedule('wj-checkout-expire','*/5 * * * *',$$select private.checkout_expire_due()$$);"]];
 if(applied)for(const f of APPLIED)out.push([f,await read(R+f+'.sql')]);
 out.push(['店主',`insert into auth.users(id,email) values('${OWNER}','owner@test.invalid');`+(applied?`insert into private.discount_owner(user_id) values('${OWNER}');`:'')]);
 return out;
}
// 第二波八支，照 docs/ROLLOUT-WAVE2-20261226.md 的順序。
export const WAVE2=['checkout-notify-isolation','checkout-safety-f1-f3-f4-f5','checkout-report-version','order-wait-reminders','order-rules-and-timing','member-numbers','member-contacts','member-overview'];
