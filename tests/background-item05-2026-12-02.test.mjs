import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const data = JSON.parse(read('../data/backgrounds.json'));
const spec = JSON.parse(read('../supabase/pending/background-product-links-2026-12-02.json'));
const sql = read('../supabase/pending/background-product-links-2026-12-02.sql');
const catalog = JSON.parse(read('./fixtures/catalog-snapshot.json'));
const by = id => data.records.find(r => r.background_id === id) ?? data.additional_announced_events.find(e => e.former_background_id === id);
const TRAILS = data.additional_announced_events.find(e => e.event_id === 'dynamax-trails-2026');

test('GO Fest 2026 city windows are verified and costume rewards keep the player-reported limit', () => {
  const expected = {
    'BG-0136': ['May 25th - June 1st 2026', 131, 'https://x.com/HRZ_Rnachi1224/status/2061342753267896760'],
    'BG-0140': ['June 4th - 7th 2026', 239, 'https://x.com/cucciflora/status/2063629819401711815'],
    'BG-0141': ['June 11th - 14th 2026', 77, 'https://x.com/StuartBeckMP/status/2065843458250600505'],
  };
  for (const [id, [dates, dex, url]] of Object.entries(expected)) {
    const r = by(id), p = r.pokemon.find(x => x.dex === dex);
    assert.equal(r.year_verified, true, id);
    assert.equal(r.dates_source, dates, id);
    assert.equal(r.start_date < r.end_date || r.start_date === r.end_date, true);
    assert.ok(p.method_sources.includes(url), id);
    assert.ok(p.method_sources.includes('https://bulbapedia.bulbagarden.net/wiki/Timed_Research/GO_Fest_2026:_Complete'), id);
    assert.equal(p.reward_per_account, 1);
    assert.equal(p.reward_quantity_evidence, 'owner-provided-player-report');
    assert.match(p.method_en, /player.report/i);
    assert.match(p.method_en, /per account/);
    assert.match(p.method_zh, /不是擊敗後直接遭遇/);
  }
  const chicago = by('BG-0140').pokemon.find(p => p.dex === 239);
  assert.equal(chicago.method_evidence, 'firsthand-report-crosschecked');
  assert.match(chicago.method_en, /four Chicago City District/);
  assert.match(chicago.method_en, /Sierra/);
});

test('Sydney and Buenos Aires source dates cover both days and stay without an official URL', () => {
  for (const id of ['BG-0079', 'BG-0081']) {
    const r = by(id);
    assert.equal(r.dates_source, 'December 13th - 14th 2025');
    assert.equal(r.start_date, '2025-12-13');
    assert.equal(r.end_date, '2025-12-14');
    assert.deepEqual(r.official_sources, []);
    assert.match(r.date_note_zh, /待確認/);
    assert.match(r.date_note_zh, /official_sources 留空/);
    assert.match(r.method_zh, /額外日的背景發放仍缺/);
    assert.equal(r.notes.some(n => n.includes('https://pokemongo.com/en/featured-in-person-events/citysafari')), false);
  }
});

test('Mexico City lists the 13 missing encounters without turning them into an official guarantee', () => {
  const r = by('BG-0213');
  assert.equal(r.pokemon.length, 20);
  const added = [705, 462, 212, 395, 959, 376, 411, 230, 103, 330, 635, 706, 784];
  assert.deepEqual(r.pokemon.slice(7).map(p => p.dex), added);
  for (const dex of [462, 376, 411]) {
    const p = r.pokemon.find(x => x.dex === dex);
    assert.equal(p.method_status, 'reviewed', String(dex));
    assert.equal(p.method_evidence, 'original-player-report');
    assert.match(p.method_zh, /不是官方保證/);
  }
  for (const dex of [705, 212, 395, 959, 230, 103, 330, 635, 706, 784]) {
    const p = r.pokemon.find(x => x.dex === dex);
    assert.equal(p.method_status, 'unconfirmed', String(dex));
    assert.match(p.method_zh, /不是官方保證/);
  }
  assert.equal(r.pokemon.find(p => p.dex === 705).variant_id, 'sliggoo-hisuian');
  assert.match(r.pokemon.find(p => p.dex === 103).name_zh, /阿羅拉/);
  for (const id of ['BG-0212', 'BG-0213']) {
    const p = by(id).pokemon.find(x => x.dex === 884);
    assert.match(p.method_zh, /必得/);
    assert.match(p.method_en, /Special Research explicitly/);
    assert.match(p.method_en, /guaranteed/);
    assert.match(p.method_zh, /六星極巨對戰捕獲有機會/);
  }
  assert.equal(by('BG-0212').pokemon.length, 20);
  assert.match(by('BG-0212').notes_en[0], /stamp rally are not promised/);
  assert.match(r.notes_en[0], /stamp rally are not promised/);
});

test('Dark Skies reprint records the pass window, adds Espurr to Max Battles, and leaves ended rows released', () => {
  const r = by('BG-0235');
  assert.equal(r.upcoming_pokemon.length, 55);
  assert.ok(r.upcoming_pokemon.every(p => p.release_state === 'released'));
  const espurr = r.upcoming_pokemon.find(p => p.dex === 677);
  assert.equal(espurr.method_status, 'reviewed');
  assert.equal(espurr.start_date, '2026-11-23');
  assert.match(espurr.method_zh, /極巨對戰/);
  assert.match(espurr.method_zh, /待確認/);
  const pass = r.go_pass_pokemon.find(p => p.dex === 677);
  assert.equal(pass.method_status, 'unconfirmed');
  assert.match(pass.method_zh, /紫色泡狀雲霧/);
  assert.equal(r.go_pass_pokemon.length, 58);
  assert.match(r.return_note_zh, /11\/14 10:00/);
  assert.match(r.return_note_zh, /11\/25 20:00/);
  assert.doesNotMatch(r.return_note_zh, /暫不計入/);
  assert.equal(r.upcoming_pokemon.find(p => p.dex === 113).method_status, 'reviewed');
  assert.equal(TRAILS.end_date, '2026-11-23');
  assert.equal(TRAILS.activity.schedule.end, '2026-11-23T20:00');
  assert.equal(TRAILS.activity.early_access.start, '2026-11-14T10:00');
  assert.equal(TRAILS.activity.remote_background.basis, 'pending');
  assert.match(TRAILS.notes.join('\n'), /11\/25 20:00/);
  assert.match(TRAILS.notes_en.join(' '), /remote background eligibility still need evidence/i);
});

test('Blanche GO Pass rerun is on the team background, not the Tokyo location background', () => {
  const r = by('BG-0222');
  const note = r.notes.find(n => n.includes('布蘭雪的求知之旅'));
  assert.match(note, /2026\/5\/26–6\/1/);
  assert.match(note, /第 30 階/);
  assert.match(note, /不是 GO Fest 2026 東京地點背景/);
  assert.match(note, /待確認/);
  assert.ok(r.catalog_sources.includes("https://www.serebii.net/pokemongo/events/blanche'squestforknowledge.shtml"));
  assert.ok(r.catalog_sources.includes('https://pokemongohub.net/post/event/blanches-quest-for-knowledge/'));
  assert.equal(r.official_sources.includes('https://pokemongohub.net/post/event/blanches-quest-for-knowledge/'), false);
});

test('items the cross-check left pending are not promoted', () => {
  assert.equal(by('BG-0014').pokemon.find(p => p.dex === 805).method_status, 'unconfirmed');
  assert.equal(by('BG-0048').pokemon.length, 1);
  assert.equal(by('BG-0048').pokemon[0].name_en, 'Pikachu');
  assert.equal(by('BG-0280').artwork_reuse.background_id, 'BG-0008');
  assert.match(by('BG-0280').pokemon.find(p => p.dex === 94).method_zh, /遠距取得背景資格待確認/);
  assert.equal(by('BG-0236').name_zh, '千變萬化的故事');
  const blocked = [
    'https://x.com/hudsonrunner12/status/2119831813187313987',
    'https://x.com/ChoCOData/status/2124639208229011630',
    'https://x.com/HRZ_Rnachi1224/status/2061342753267896760',
  ];
  for (const id of ['BG-0236', 'BG-0280', 'BG-0008']) {
    const blob = JSON.stringify(by(id));
    for (const url of blocked) assert.equal(blob.includes(url), false, id + ' ' + url);
  }
  assert.equal(data.review_counts.date_details_pending, data.records.filter(r => !r.start_date).length);
  assert.deepEqual(data.records.filter(r => !r.start_date && r.release_state === 'needs-verification').map(r => r.background_id), ['BG-0072', 'BG-0276', 'BG-0277']);
});

test('the 34 product links are a pending override, not a catalog-json or snapshot edit', () => {
  assert.equal(spec.status, 'not-applied');
  assert.equal(new Set(spec.links.map(l => l.sku)).size, 34);
  assert.equal(spec.links.length, 40);
  assert.deepEqual(spec.do_not_link.map(x => x.sku), ['WJ-0244', 'WJ-0245', 'WJ-0246']);
  const products = new Map(catalog.products.map(p => [p.sku, p]));
  const edges = new Map();
  for (const [bid, row] of Object.entries(spec.backgrounds)) {
    assert.ok(by(bid), bid);
    edges.set(bid, row.add);
    for (const id of row.add) assert.equal(row.keep.includes(id), false, bid);
    for (const id of [...row.keep, ...row.add]) assert.match(id, /^[0-9a-f-]{36}$/);
  }
  for (const link of spec.links) {
    const product = products.get(link.sku);
    assert.equal(product.id, link.product_id, link.sku);
    assert.ok(product.tags.includes('背景'), link.sku);
    assert.ok(edges.get(link.background_id).includes(link.product_id), link.sku);
    assert.equal((by(link.background_id).related_product_ids ?? []).includes(link.product_id), false, link.sku);
  }
  for (const blocked of spec.do_not_link) assert.equal(sql.includes(blocked.product_id), false, blocked.sku);
  assert.match(sql, /尚未套用/);
  assert.equal(sql.includes(JSON.stringify(spec.backgrounds)), true);
});

async function apply(db) {
  await db.exec(read('./checkout-fixture.sql'));
  await db.exec(sql);
}

test('pending link SQL unions ids, keeps older links, and does nothing on a second run', async () => {
  const db = new PGlite();
  await apply(db);
  const doc = (await db.query("select value from public.app_settings where key='background_catalog_overrides'")).rows[0].value;
  const entries = doc.entries;
  assert.deepEqual(Object.keys(entries).sort(), Object.keys(spec.backgrounds).sort());
  for (const [bid, row] of Object.entries(spec.backgrounds)) {
    const entry = entries[bid];
    assert.equal(entry.is_visible, true, bid);
    assert.deepEqual(entry.fields, ['related_product_ids'], bid);
    assert.deepEqual(entry.record.related_product_ids, [...new Set([...row.keep, ...row.add])].sort(), bid);
    assert.equal(entry.version, 1, bid);
  }
  const before = JSON.stringify(entries);
  await db.exec(sql);
  const again = (await db.query("select value from public.app_settings where key='background_catalog_overrides'")).rows[0].value.entries;
  assert.equal(JSON.stringify(again), before);
});

test('pending link SQL keeps a live extra id and does not adopt a stale unapplied list', async () => {
  const db = new PGlite();
  await db.exec(read('./checkout-fixture.sql'));
  const extra = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const stale = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const preset = {
    entries: {
      'BG-0190': {
        background_id: 'BG-0190', is_visible: true, version: 3, fields: ['related_product_ids'],
        record: {related_product_ids: [extra]},
      },
      'BG-0042': {
        background_id: 'BG-0042', is_visible: true, version: 2, fields: ['name_zh'],
        record: {name_zh: '歐洲公路之旅 2025 倫敦', related_product_ids: [stale]},
      },
    },
    receipts: {keep: {actor: 'not-touched'}},
  };
  await db.query('insert into public.app_settings(key,value) values($1,$2::jsonb)', ['background_catalog_overrides', JSON.stringify(preset)]);
  await db.exec(sql);
  const doc = (await db.query("select value from public.app_settings where key='background_catalog_overrides'")).rows[0].value;
  const worlds = doc.entries['BG-0190'];
  assert.equal(worlds.version, 4);
  assert.ok(worlds.record.related_product_ids.includes(extra));
  for (const id of spec.backgrounds['BG-0190'].add) assert.ok(worlds.record.related_product_ids.includes(id));
  const london = doc.entries['BG-0042'];
  assert.deepEqual(london.fields, ['name_zh', 'related_product_ids']);
  assert.equal(london.record.name_zh, '歐洲公路之旅 2025 倫敦');
  assert.equal(london.record.related_product_ids.includes(stale), false);
  assert.deepEqual(london.record.related_product_ids, spec.backgrounds['BG-0042'].add);
  assert.deepEqual(doc.receipts, preset.receipts);
});
