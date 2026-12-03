import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
test('pg_cron backs up the often-skipped product share sync: 4 fixed runs plus an hourly run only when new images exist',async()=>{
 const sql=await readFile(new URL('../supabase/review/product-shares-dispatch.sql',import.meta.url),'utf8');
 assert.ok(sql.includes("actions/workflows/product-shares-sync.yml/dispatches"));
 assert.ok(sql.includes("vault.decrypted_secrets where name='wj_github_actions_token'"),'token from vault, never in the file');
 assert.doesNotMatch(sql,/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_/,'no token literal');
 assert.ok(sql.includes("cron.schedule('wu-jacky-product-shares','22 2,6,10,14 * * *'"));
 assert.ok(sql.includes("cron.schedule('wu-jacky-product-shares-new-images','37 * * * *','select private.dispatch_product_shares(true)')"));
 assert.match(sql,/revoke all on function private\.dispatch_product_shares\(boolean\) from public,anon,authenticated/);
 const wf=await readFile(new URL('../.github/workflows/product-shares-sync.yml',import.meta.url),'utf8');
 assert.ok(wf.includes('workflow_dispatch'),'dispatchable');assert.ok(wf.includes('group: main-data-writer'),'queued with the other data writers');
});
