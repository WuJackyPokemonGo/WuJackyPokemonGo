import test from 'node:test';import assert from 'node:assert/strict';
import {secondCardless} from '../checkout-service.mjs';
import {readFileSync} from 'node:fs';
test('a second cardless bank shows only when name, 3-digit code, account and holder are all valid',()=>{
 const ok={bank_name_2:'中國信託',bank_code_2:'822',bank_account_2:'123456789012',account_name_2:'吳'};
 assert.equal(secondCardless(ok),true);
 for(const k of Object.keys(ok))assert.equal(secondCardless({...ok,[k]:''}),false,k);
 assert.equal(secondCardless({...ok,bank_code_2:'82'}),false);assert.equal(secondCardless({...ok,bank_account_2:'12a45'}),false);
 assert.equal(secondCardless({}),false);assert.equal(secondCardless(null),false);
});
test('owner settings offer the optional second cardless bank fields',()=>{
 const src=readFileSync(new URL('../checkout-admin-ui.mjs',import.meta.url),'utf8');
 for(const k of ['bank_name_2','bank_code_2','bank_account_2','account_name_2'])assert.ok(src.includes(`'${k}'`),k);
});
