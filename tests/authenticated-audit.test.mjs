import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';
// Once customers can sign up, anything granted to `authenticated` is reachable by any customer.
// Every such function must be reviewed here: public by design, member-scoped, or admin-checked.
const REVIEWED={
 'private.storefront_catalog':'public catalogue (also anon)','public.storefront_catalog':'public catalogue (also anon)',
 'private.track_store_event':'anonymous page analytics','public.track_background_event':'anonymous page analytics',
 'private.admin_analytics_report':'admin','private.admin_checkout':'admin','public.admin_checkout':'admin wrapper',
 'private.admin_complete_order_and_deduct_stock':'admin','private.admin_store_operation':'admin',
 'public.admin_crm_import_threads':'admin','private.admin_members':'admin','public.admin_members':'admin wrapper'
};
const sqlFiles=async()=>{const dir=new URL('../supabase/production/',import.meta.url);const files=(await readdir(dir)).filter(f=>f.endsWith('.sql')).map(f=>new URL(f,dir));files.push(new URL('../supabase/review/self-checkout.sql',import.meta.url));return Promise.all(files.map(async f=>[f.pathname.split('/').pop(),await readFile(f,'utf8')]))};
test('every function granted to authenticated is on the reviewed list',async()=>{
 const granted=new Set();for(const [,sql] of await sqlFiles())for(const m of sql.matchAll(/grant\s+execute\s+on\s+function\s+([a-z_.]+)\s*\([^)]*\)\s+to\s+([a-z_,\s]+)/gi))if(/\bauthenticated\b/i.test(m[2]))granted.add(m[1].toLowerCase());
 const unknown=[...granted].filter(f=>!REVIEWED[f]);assert.deepEqual(unknown,[],'review these before granting to authenticated');
});
test('every admin function body checks is_store_admin (wrappers call a checked private function)',async()=>{
 const all=(await sqlFiles()).map(x=>x[1]).join('\n');
 for(const [name,why] of Object.entries(REVIEWED)){if(!/^admin/.test(why))continue;
  const re=new RegExp(`create (or replace )?function ${name.replace('.','\\.')}\\s*\\(`,'i');const at=all.search(re);assert.ok(at>=0,name+' defined');
  const body=all.slice(at,all.indexOf('$$;',all.indexOf('$$',at)+2)+3);
  if(/wrapper/.test(why)){const target=body.match(/select\s+(?:\*\s+from\s+)?(private\.[a-z_]+)\(/i)?.[1];assert.ok(target&&REVIEWED[target]==='admin',name+' wraps a checked function')}
  else assert.match(body,/is_store_admin\(\)|admin_profiles/,name+' checks admin');
 }
});
test('admin page signs out a restored session that is not an admin',async()=>{const js=await readFile(new URL('../cloud-admin.mjs',import.meta.url),'utf8');assert.match(js,/管理員權限\/\.test\(error\?\.message\|\|''\)\)\{clearPrivateUI\(\);try\{await service\.logout\(\)\}catch\{\}/)});
