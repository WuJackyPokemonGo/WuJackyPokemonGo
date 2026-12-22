// 真機驗收用假訂單伺服器：不能連到任何 Supabase 專案，也不能接受下單或回報。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createManualServer,LOOKUP_CODE,ORDER_ID} from '../scripts/manual-resume-check.mjs';
import {parseLookupCode} from '../checkout-service.mjs';
import {isPublished} from '../scripts/stage-pages.mjs';
test('假訂單伺服器只連本機、狀態可切換、不接受下單，而且不會發布到網站',async t=>{
 const server=createManualServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const at='http://127.0.0.1:'+server.address().port,get=async p=>fetch(at+p);
 const bundle=await(await get('/assets/checkout.bundle.js')).text();
 assert.doesNotMatch(bundle,/https:\/\/[a-z0-9]+\.supabase\.co/);assert.match(bundle,/\/__mock/);
 const page=await get('/checkout.html');
 assert.match(page.headers.get('content-security-policy'),/^default-src 'self'/);
 assert.doesNotMatch(page.headers.get('cache-control'),/no-store/);
 const call=action=>fetch(at+'/__mock/functions/v1/self-checkout',{method:'POST',body:JSON.stringify({action})});
 assert.equal(parseLookupCode(LOOKUP_CODE).id,ORDER_ID);
 assert.equal((await(await call('lookup')).json()).data.payment_reported,false);
 await fetch(at+'/__test/state?s=reported',{method:'POST'});
 assert.equal((await(await call('lookup')).json()).data.payment_reported,true);
 await fetch(at+'/__test/state?s=fail',{method:'POST'});await assert.rejects(call('lookup'));
 for(const action of ['create','report','cancel'])assert.equal((await call(action)).status,400,action);
 assert.equal((await(await get('/__test/state')).json()).lookups,3);
 assert.equal((await get('/PROGRESS.md')).status,404);
 assert.equal(isPublished('scripts/manual-resume-check.mjs'),false);
});
