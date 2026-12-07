import {withoutOverseas} from './overseas-revert.mjs';import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {taiwanMethodCards} from '../checkout-service.mjs';import {launchChecklist} from '../checkout-admin-ui.mjs';
test('buyer buttons: second cardless bank hidden until configured; both buttons name their bank',()=>{
 const one=taiwanMethodCards({payment_methods:['bank','cardless'],cardless_banks:{cardless:'中國信託'}});
 assert.deepEqual(one.map(c=>c.value),['bank','cardless','p8591','linepay']);assert.equal(one[1].zh,'無卡存款');
 const two=taiwanMethodCards({payment_methods:['bank','cardless','cardless2'],cardless_banks:{cardless:'中國信託',cardless2:'國泰世華'}});
 assert.deepEqual(two.filter(c=>c.value.startsWith('cardless')).map(c=>[c.zh,c.en,c.available]),[['無卡存款（中信）','Cardless deposit (CTBC)',true],['無卡存款（國泰）','Cardless deposit (Cathay United)',true]]);
});
test('admin checklist reports the second bank separately',()=>{
 const acct={bank_name:'國泰世華',bank_code:'013',bank_account:'123456789012',account_name:'測試'};
 assert.equal(launchChecklist({payment_methods:{cardless2:acct}}).methods.cardless2,true);
 assert.equal(launchChecklist({payment_methods:{cardless2:{...acct,bank_code:'13'}}}).methods.cardless2,false);
});
test('SQL: cardless2 is a self-service method once complete, snapshots its own account, and config names the banks',async()=>{
 const fixture=await readFile(new URL('./checkout-fixture.sql',import.meta.url),'utf8'),sql=await readFile(new URL('../supabase/review/self-checkout.sql',import.meta.url),'utf8');
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);const q=async(s,a=[])=>(await db.query(s,a)).rows;
 const cfg=m=>({payment_methods:m});const acct=(n,c)=>({bank_name:n,bank_code:c,bank_account:'123456789012',account_name:'測試'});
 assert.deepEqual((await q('select private.checkout_methods($1::jsonb) m',[JSON.stringify(cfg({cardless:acct('中國信託','822')}))]))[0].m,['cardless']);
 assert.deepEqual((await q('select private.checkout_methods($1::jsonb) m',[JSON.stringify(cfg({cardless:acct('中國信託','822'),cardless2:acct('國泰世華','013')}))]))[0].m,['cardless','cardless2']);
 assert.deepEqual((await q('select private.checkout_methods($1::jsonb) m',[JSON.stringify(cfg({cardless2:{...acct('國泰世華','013'),account_name:''}}))]))[0].m,['cardless2'],'holder name optional since 12/08');
 await q(`update app_settings set value=jsonb_set(jsonb_set(value,'{payment_methods,cardless}',$1::jsonb),'{payment_methods,cardless2}',$2::jsonb) where key='self_checkout'`,[JSON.stringify(acct('中國信託','822')),JSON.stringify(acct('國泰世華','013'))]);
 const conf=(await q("select private.self_checkout('config','{}'::jsonb,null) c"))[0].c;
 assert.deepEqual(conf.cardless_banks,{cardless:'中國信託',cardless2:'國泰世華'});assert.ok(conf.payment_methods.includes('cardless2'));
 assert.ok(!JSON.stringify(conf).includes('123456789012'),'account numbers are not in the public config');
});
const beforeHolderOptional=s=>s.replace(/(\{payment_methods,(cardless2?),account_name\}',''\)\)\))<=100 then/g,'$1 between 1 and 100 then');// 12/08 戶名改選填之前的版本
test('production patch carries the same checkout_methods body as self-checkout.sql',async()=>{
 const canon=beforeHolderOptional(withoutOverseas(await readFile(new URL('../supabase/review/self-checkout.sql',import.meta.url),'utf8'),await readFile(new URL('../supabase/review/overseas-orders.sql',import.meta.url),'utf8'))),patch=await readFile(new URL('../supabase/review/checkout-cardless2.sql',import.meta.url),'utf8');
 const body=(s,h)=>{const a=s.indexOf(h);return s.slice(a+h.length,s.indexOf('$$;',a))};
 assert.equal(body(patch,'create or replace function private.checkout_methods(p_cfg jsonb)'),body(canon,'create function private.checkout_methods(p_cfg jsonb)'));
});
