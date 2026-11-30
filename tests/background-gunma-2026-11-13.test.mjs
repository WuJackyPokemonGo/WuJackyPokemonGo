import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const data = JSON.parse(readFileSync(new URL('../data/backgrounds.json', import.meta.url)));
const by = id => data.records.find(r => r.background_id === id);
const PLAYER_SOURCES = [
  'https://x.com/KUMA464919/status/2121063150372126772',
  'https://x.com/Aramisu_Poke/status/2121068966428967129',
  'https://x.com/juncuri/status/2121070320316748191',
  'https://x.com/YhSaru/status/2121572053082153117',
  'https://x.com/hiro_pokemongo/status/2121936607037288912',
];
// SHA-256 of JSON.stringify(every record except BG-0285) on main at 1d2421239da2676ae520b89a6342f473a90b84f7.
const OTHER_RECORDS_SHA256 = '6ae233dd652adfe2c629a37aefbedec77378fc2ee210c69c47bf20d75bd0b11f';

test('BG-0285 start date is the player-tested first Gunma stamp day, not an official announcement', () => {
  const r = by('BG-0285');
  assert.ok(r);
  assert.equal(r.release_state, 'upcoming');
  assert.equal(r.start_date, '2026-11-13');
  assert.equal(r.end_date, undefined);
  assert.equal(r.availability_evidence, 'original-player-report');
  assert.deepEqual(r.player_sources, PLAYER_SOURCES);
  assert.equal(r.checked_on, '2026-11-30');
  assert.equal(r.evidence_reviewed_on, '2026-11-30');
  assert.match(r.dates_source, /player-tested/i);
  assert.match(r.dates_source, /not an official announcement/i);
  assert.ok(r.catalog_sources.includes('https://pokemongo-raku.com/post130804'));
  assert.ok(r.catalog_sources.includes('https://x.com/pokemongoraku/status/2122659263826768351'));
  assert.deepEqual(r.official_sources, ['https://pokemongo.com/ja/news/pokelid_full']);
  assert.match(r.date_note_zh, /10\/23/);
  assert.match(r.date_note_zh, /10\/28/);
  assert.match(r.date_note_zh, /澀川市、沼田市、長野原町/);
  assert.match(r.date_note_zh, /0\/3/);
  assert.match(r.date_note_zh, /待確認/);
  assert.match(r.date_note_zh, /下仁田、館林/);
  assert.match(r.date_note_zh, /2026年11月14日/);
  assert.match(r.date_note_zh, /吹割之瀧/);
  assert.match(r.date_note_zh, /2026\/11\/15、群馬縣長野原町/);
  assert.match(r.date_note_zh, /玩家實測，不是官方公告/);
  assert.match(r.date_note_en, /October 23/);
  assert.match(r.date_note_en, /October 28 through late November/);
  assert.match(r.date_note_en, /Fukiware Falls/);
  assert.match(r.date_note_en, /player-tested evidence, not an official announcement/);
  assert.match(r.method_zh, /第一批於11\/13開放/);
  assert.match(r.method_zh, /下仁田、館林其後才加入/);
  assert.doesNotMatch(r.method_zh, /仍待確認/);
  assert.match(r.method_en, /first batch opened on November 13/);
  assert.match(r.method_en, /Shimonita and Tatebayashi were added later/);
  assert.doesNotMatch(r.method_en, /not yet confirmed/);
  assert.match(r.notes_en.join('\n'), /no traceable original player redemption screenshot or video/i);
  assert.match(r.notes_en.join('\n'), /October 23.*November 9/i);
  assert.ok(r.notes.includes('確認有人在遊戲內取得後再改為已推出。'));
  const added = r.notes.at(-1);
  const addedEn = r.notes_en.at(-1);
  assert.match(added, /^2026-11-30：/);
  assert.match(added, /玩家實測（不是官方公告）/);
  assert.match(added, /2121657473195237721/);
  assert.match(added, /地點圖示、看不到圖樣/);
  assert.match(addedEn, /^2026-11-30:/);
  assert.match(addedEn, /player-tested evidence, not an official announcement/);
  assert.match(addedEn, /not used as background proof/);
  assert.equal(r.notes.filter(n => n.startsWith('2026-11-30')).length, 1);
  assert.equal(r.notes_en.filter(n => n.startsWith('2026-11-30')).length, 1);
});

test('BG-0285 player sources are not copied onto any other background', () => {
  const others = data.records.filter(r => r.background_id !== 'BG-0285');
  const hash = createHash('sha256').update(JSON.stringify(others)).digest('hex');
  assert.equal(hash, OTHER_RECORDS_SHA256);
  assert.equal(others.length, 284);
  for (const id of ['BG-0236', 'BG-0231']) {
    const blob = JSON.stringify(by(id));
    assert.equal(by(id).release_state, 'released');
    for (const url of [...PLAYER_SOURCES, 'https://x.com/pokemongoraku/status/2122659263826768351', 'https://x.com/shiro384728/status/2121657473195237721']) {
      assert.equal(blob.includes(url), false, id + ' ' + url);
    }
  }
  for (const r of others) {
    const blob = JSON.stringify(r);
    for (const url of PLAYER_SOURCES) assert.equal(blob.includes(url), false, r.background_id);
  }
  assert.deepEqual(data.records.filter(r => !r.start_date).map(r => r.background_id), ['BG-0072', 'BG-0276', 'BG-0277']);
  assert.equal(data.review_counts.date_details_pending, 3);
});
