import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
// Jacky 12/08：無卡存款的戶名改成選填（跟轉帳一樣）；空白不再讓整個付款方式「暫不開放」。
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const canonical=async()=>{const s=await read('supabase/review/self-checkout.sql');const a=s.indexOf('create function private.checkout_methods');return s.slice(a,s.indexOf('$$;',a)+3)};
async function db(fn){const d=new PGlite();await d.exec("create schema private;create function private.checkout_overseas_methods() returns text[] language sql as $$select array['payme']$$;");await d.exec(fn);return d}
const def=async d=>(await d.query("select pg_get_functiondef('private.checkout_methods(jsonb)'::regprocedure) d")).rows[0].d;
const cfg=holder=>({payment_methods:{cardless:{bank_name:'中國信託',bank_code:'822',bank_account:'123456789012',account_name:holder},cardless2:{bank_name:'國泰世華',bank_code:'013',bank_account:'123456789012',account_name:holder},bank:{bank_name:'國泰世華',bank_code:'013',bank_account:'123456789012',account_name:''}}});
test('戶名空白時兩家無卡存款都開放；超過 100 字仍擋',async()=>{const d=await db(await canonical());
 const m=async c=>(await d.query('select private.checkout_methods($1::jsonb) m',[JSON.stringify(c)])).rows[0].m;
 assert.deepEqual(await m(cfg('')),['bank','cardless','cardless2']);assert.deepEqual(await m(cfg('吳O威')),['bank','cardless','cardless2']);
 assert.deepEqual(await m(cfg('x'.repeat(101))),['bank'])});
test('修補檔：套在舊版後與 canonical 相同，重跑不改',async()=>{const fn=await canonical(),patch=await read('supabase/review/cardless-holder-optional.sql');
 const oldFn=fn.replace(/(\{payment_methods,(cardless2?),account_name\}',''\)\)\))<=100 then/g,"$1 between 1 and 100 then");assert.notEqual(oldFn,fn);
 const want=await def(await db(fn)),old=await db(oldFn);assert.notEqual(await def(old),want);
 await old.exec(patch);assert.equal(await def(old),want);await old.exec(patch);assert.equal(await def(old),want)});
test('後台：無卡存款戶名標成選填、檢查清單不再要求戶名；LINE Pay 不寫朋友代收',async()=>{const s=await read('checkout-admin-ui.mjs');
 assert.doesNotMatch(s,/朋友代收/);assert.doesNotMatch(s,/m\.cardless2?\?\.account_name/);assert.equal((s.match(/戶名（選填，留空就不顯示給客人）/g)||[]).length,3)});
