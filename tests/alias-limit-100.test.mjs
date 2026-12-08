import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const patch=readFileSync(new URL('../supabase/production/alias-limit-100.sql',import.meta.url),'utf8');
test('alias limit patch targets the save RPC, is idempotent and fails loudly without its anchor',()=>{
 assert.match(patch,/private\.admin_save_catalog_product\(uuid,timestamp with time zone,jsonb,uuid\[\]\)/);
 assert.match(patch,/aliases'\)>30 then/);assert.match(patch,/aliases'\)>100 then/);
 assert.match(patch,/if position\(new_t in src\)>0 then return; end if;/);
 assert.match(patch,/raise exception 'alias limit anchor not found'/);
});
test('front-end alias limit matches the database (100)',()=>{
 assert.match(readFileSync(new URL('../catalog-service.mjs',import.meta.url),'utf8'),/clean\.length>100/);
});
