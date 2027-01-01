// 條款第 18、19 條草稿：正式條款在資料庫，這份 SQL 只加在最後、不改 1～17 條。第 18 條用 2026-12-31 核准中英文。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const sql=await read('supabase/review/terms-clauses-18-19.sql');
const fixture=await read('tests/checkout-fixture.sql'),canon=await read('supabase/review/self-checkout.sql');

test('terms-clauses-18-19: draft SQL keeps clauses 1-17, bumps the version, and uses the approved clause 18 text',()=>{
 assert.match(sql,/draft only, owner approval is missing/);
 assert.match(sql,/new_version text:='2027-01-01'/);
 assert.match(sql,/terms_version' is distinct from '2026-12-29'/);
 assert.match(sql,/18\. 球種｜商品未標示球種者，以實際交付為準；商品圖片僅供示意。若已明確標示商品規格或另有交易約定，仍依該標示及約定為準。/);
 assert.match(sql,/18\. Poké Ball Type \| If no Poké Ball type is specified for a product, the type actually delivered applies\. Product images are for illustration only\. Any expressly stated product specifications or agreed transaction terms still apply\./);
 assert.doesNotMatch(sql,/18\. TODO/);
 assert.doesNotMatch(sql,/jsonb_build_object\('terms_zh',zh,'terms_en',en,'terms_ja'/);
 assert.match(sql,/19\. 付款後反悔取消｜/);
 assert.match(sql,/未交付品項的實付金額預設退為本站購物餘額/);
 assert.match(sql,/如您要求退回現金，本店將依法退還/);
 assert.match(sql,/本條不影響消費者依法享有的權利/);
 assert.match(sql,/19\. Change-of-mind cancellations after payment \|/);
 assert.match(sql,/refunded as store credit by default/);
 assert.match(sql,/This article does not affect consumers' statutory rights/);
 assert.doesNotMatch(sql,/第 1[0-7] 條｜/);
 assert.doesNotMatch(sql,/\b\d+\s*(days?|天|日)\b/i);
 assert.match(sql,/terms-en-limit-12000\.sql/);
});

test('terms-clauses-18-19: running the draft against local checkout settings aborts and writes nothing',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(canon);
 const before=(await db.query("select value->>'terms_version' v,value->>'terms_zh' zh,value->>'terms_en' en from app_settings where key='self_checkout'")).rows[0];
 await assert.rejects(db.exec(sql),/draft only/);
 await db.exec('rollback');
 const after=(await db.query("select value->>'terms_version' v,value->>'terms_zh' zh,value->>'terms_en' en from app_settings where key='self_checkout'")).rows[0];
 assert.deepEqual(after,before);
});
