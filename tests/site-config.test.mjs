import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';
import {environmentFor,PROJECTS,ENVIRONMENT,SUPABASE_URL,isProductionOrigin} from '../site-config.mjs';
import {visitSource} from '../analytics.mjs';
test('only the live site uses production; previews and local copies use the test project',()=>{
 assert.equal(environmentFor('wujackypokemongo.github.io'),'production');
 for(const h of ['localhost','127.0.0.1','wujacky-preview.pages.dev','abc123.wujacky-preview.pages.dev','evil-wujackypokemongo.github.io.example.com'])assert.equal(environmentFor(h),'test',h);
 assert.equal(environmentFor(null),'production','server-side scripts');assert.equal(ENVIRONMENT,'production');assert.equal(SUPABASE_URL,PROJECTS.production.url);
 assert.notEqual(PROJECTS.production.url,PROJECTS.test.url);
 for(const p of Object.values(PROJECTS))assert.match(p.publishableKey,/^sb_publishable_/,'publishable keys only');
});
test('no file still uses the old misleading STAGING_* names',async()=>{
 const files=(await readdir(new URL('..',import.meta.url))).filter(f=>f.endsWith('.mjs'));
 for(const f of files){const t=await readFile(new URL('../'+f,import.meta.url),'utf8');assert.doesNotMatch(t,/STAGING_URL|STAGING_PUBLISHABLE_KEY|staging-config/,f)}
});
test('custom domain wujacky.com counts as the live site before and after the switch',()=>{
 for(const h of ['wujacky.com','www.wujacky.com'])assert.equal(environmentFor(h),'production',h);
 for(const h of ['wujacky.com.evil.test','evilwujacky.com','shop.wujacky.com'])assert.equal(environmentFor(h),'test',h);
 for(const o of ['https://wujacky.com','https://www.wujacky.com','https://wujackypokemongo.github.io'])assert.equal(isProductionOrigin(o),true,o);
 for(const o of ['http://wujacky.com','https://wujacky.com:8443','https://wujacky.com.evil.test','not a url'])assert.equal(isProductionOrigin(o),false,o);
 assert.equal(visitSource('https://wujacky.com/shop.html','https://wujacky.com/'),null,'own site is not a referrer');
});
