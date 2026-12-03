import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';
import {environmentFor,PROJECTS,ENVIRONMENT,SUPABASE_URL,SELF_CHECKOUT_ENTRY} from '../site-config.mjs';
test('only the live site uses production; previews and local copies use the test project',()=>{
 assert.equal(environmentFor('wujackypokemongo.github.io'),'production');
 for(const h of ['localhost','127.0.0.1','wujacky-preview.pages.dev','abc123.wujacky-preview.pages.dev','evil-wujackypokemongo.github.io.example.com'])assert.equal(environmentFor(h),'test',h);
 assert.equal(environmentFor(null),'production','server-side scripts');assert.equal(ENVIRONMENT,'production');assert.equal(SUPABASE_URL,PROJECTS.production.url);
 assert.notEqual(PROJECTS.production.url,PROJECTS.test.url);
 for(const p of Object.values(PROJECTS))assert.match(p.publishableKey,/^sb_publishable_/,'publishable keys only');
 assert.equal(SELF_CHECKOUT_ENTRY,false,'cart self-checkout button stays off until this one value is set true');
});
test('no file still uses the old misleading STAGING_* names',async()=>{
 const files=(await readdir(new URL('..',import.meta.url))).filter(f=>f.endsWith('.mjs'));
 for(const f of files){const t=await readFile(new URL('../'+f,import.meta.url),'utf8');assert.doesNotMatch(t,/STAGING_URL|STAGING_PUBLISHABLE_KEY|staging-config/,f)}
});
