import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const sql = read('supabase/pending/background-product-links-2026-12-04.sql');
const groups = {
  'BG-0274':[270,276], 'BG-0273':[271,276], 'BG-0271':[272,276],
  'BG-0272':[273,276], 'BG-0265':[274,276], 'BG-0275':[275,276],
  'BG-0202':[257], 'BG-0206':[258], 'BG-0203':[259], 'BG-0207':[260],
  'BG-0205':[261], 'BG-0204':[262], 'BG-0235':[266,267],
};

test('pending links preserve effective overrides and repo defaults on application and retry', async () => {
  const db = new PGlite();
  try {
    const products = JSON.parse(read('tests/fixtures/catalog-snapshot.json')).products;
    const byNumber = new Map(products.map(p => [Number(p.sku?.slice(3)),p]));
    const records = JSON.parse(read('data/backgrounds.json')).records;
    const defaults = id => records.find(r => r.background_id === id).related_product_ids;
    const snapshot = JSON.parse(read('data/background-overrides-snapshot.json')).overrides;
    const initial = {entries:{
      'BG-0284': snapshot['BG-0284'],
      'BG-0235': {version:1, is_visible:true, fields:['name_zh'], record:{name_zh:'紫黑', related_product_ids:[]}},
      'BG-0202': {version:4, is_visible:true, record:{name_zh:'倫敦', related_product_ids:[]}},
    }, receipts:{example:'preserve'}};
    await db.exec('create table public.products(id uuid primary key, sku text); create table public.app_settings(key text primary key,value jsonb,updated_at timestamptz);');
    await db.query('insert into public.app_settings(key,value) values ($1,$2)', ['background_catalog_overrides',JSON.stringify(initial)]);
    const state = async () => (await db.query('select value,updated_at from public.app_settings')).rows[0];
    await assert.rejects(db.exec(sql), /UUID\/SKU/);
    await db.exec('rollback');
    assert.deepEqual((await state()).value,initial);
    for (const n of new Set(Object.values(groups).flat())) {
      const p = byNumber.get(n);
      await db.query('insert into public.products values ($1,$2)', [p.id,p.sku]);
    }
    await db.exec(sql);
    const once = await state();
    for (const [id,nums] of Object.entries(groups)) {
      const oldIds = id === 'BG-0202' ? [] : defaults(id);
      const wanted = [...new Set([...oldIds,...nums.map(n => byNumber.get(n).id)])];
      const ids = once.value.entries[id].record.related_product_ids;
      assert.deepEqual(ids,wanted,id);
    }
    assert.deepEqual(once.value.entries['BG-0284'],initial.entries['BG-0284']);
    assert.deepEqual(once.value.receipts,initial.receipts);
    assert.equal(once.value.entries['BG-0084'],undefined);
    assert.equal(once.value.entries['BG-0202'].fields,undefined);
    assert.deepEqual(once.value.entries['BG-0235'].fields,['name_zh','related_product_ids']);
    assert.equal(once.value.entries['BG-0235'].record.name_zh,'紫黑');
    await db.exec(sql);
    assert.deepEqual(await state(),once);
  } finally {
    await db.close();
  }
});
