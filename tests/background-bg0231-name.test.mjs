import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildSharePages} from '../scripts/build-share-pages.mjs';

const data = JSON.parse(readFileSync(new URL('../data/backgrounds.json', import.meta.url), 'utf8'));
const row = data.records.find(r => r.background_id === 'BG-0231');

test('BG-0231 uses the official Traditional Chinese season name', () => {
  assert.equal(row.name_zh, '快樂每一天');
  assert.equal(row.name_en, 'Delightful Days');
  assert.equal(row.image_source, 'https://pokexperience.com/pokemon-variants/backgrounds/delightfuldays.webp?v=20260816');
  assert.deepEqual(row.reference_ids, ['delightfuldays']);
  assert.deepEqual(row.related_product_ids, ['aa9b4b17-51c6-42f4-b1c3-4bd1098f88b9']);
  const html = buildSharePages().get('BG-0231');
  const file = readFileSync(new URL('../bg/BG-0231.html', import.meta.url), 'utf8');
  for (const page of [html, file]) {
    assert.match(page, /<title>快樂每一天｜Delightful Days – Pokémon GO 特殊背景 Background<\/title>/);
    assert.match(page, /property="og:title" content="快樂每一天｜Delightful Days – Pokémon GO 特殊背景 Background"/);
    assert.match(page, /property="og:image:alt" content="快樂每一天"/);
    assert.equal(page.includes('繽紛日子'), false);
  }
});
