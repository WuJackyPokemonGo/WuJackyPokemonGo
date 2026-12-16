// 權限分離：匿名（anon）只能執行白名單內的公開函式；private schema 匿名不可使用；後台函式匿名呼叫必失敗。
// 只在本機 PGlite（tests/checkout-fixture.sql ＋ supabase/review/self-checkout.sql）執行，不連任何 Supabase。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
async function setup(){const db=new PGlite();await db.exec(read('tests/checkout-fixture.sql'));await db.exec(read('supabase/review/self-checkout.sql'));return db}
// 新增開放給匿名的公開函式時，要在這裡明列並說明原因。
const ANON_PUBLIC_WHITELIST=[];
test('匿名不能使用 private schema',async()=>{
 const db=await setup();
 assert.equal((await db.query("select has_schema_privilege('anon','private','usage') u")).rows[0].u,false);
});
test('匿名可直接執行的 public 函式都在白名單內（security definer 尤其不能多）',async()=>{
 const db=await setup();
 const rows=(await db.query(`select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' f,p.proname n,p.prosecdef d,
  (select coalesce(string_agg('null::'||format_type(t,null),',' order by o),'') from unnest(p.proargtypes) with ordinality u(t,o)) a
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and has_function_privilege('anon',p.oid,'execute')`)).rows;
 const effective=[];
 for(const r of rows){
  // security invoker 的包裝函式會再呼叫 private：匿名實際呼叫一次，被拒就不算開放。
  if(!r.d){const name=r.n,args=r.a;
   let ok=true;await db.exec('set role anon');try{await db.query(`select * from public.${name}(${args})`)}catch(e){ok=!/permission denied/.test(e.message)}finally{await db.exec('reset role')}
   if(!ok)continue;}
  effective.push(r.f);
 }
 assert.deepEqual(effective.filter(f=>!ANON_PUBLIC_WHITELIST.includes(f)),[],'匿名可用的函式超出白名單');
});
test('後台函式匿名呼叫一律被拒',async()=>{
 const db=await setup();await db.exec('set role anon');
 for(const q of ["select public.admin_checkout('list','{}'::jsonb)","select public.admin_members('list','{}'::jsonb)","select * from public.admin_complete_order_and_deduct_stock(gen_random_uuid(),gen_random_uuid())"])
  await assert.rejects(db.query(q),/permission denied/,q);
});
