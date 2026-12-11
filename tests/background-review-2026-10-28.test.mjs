import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterBackgrounds,referenceArtwork,backgroundMatch} from '../backgrounds-service.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const data=read('../data/backgrounds.json'),refs=read('../data/background-reference-facts.json'),audit=read('../docs/background-coverage-review-2026-10-28.json');
test('Mexico Cubone is released, searchable and uses a verified working image instead of the broken catalog filename',()=>{
 const row=data.records.find(r=>r.background_id==='BG-0278');
 assert.equal(row.start_date,'2026-10-27');assert.equal(row.end_date,'2026-11-05');
 assert.ok(filterBackgrounds(data.records).includes(row));assert.ok(backgroundMatch(row,'卡拉卡拉'));assert.ok(backgroundMatch(row,'105'));
 assert.deepEqual(row.pokemon.map(p=>p.dex),[104]);assert.deepEqual(row.evolved_pokemon.map(p=>p.dex),[105]);
 assert.equal(row.evolved_pokemon[0].acquisition,'evolution');
 assert.equal(referenceArtwork(row,refs),audit.image_check.url);
 assert.ok(row.official_sources.includes('https://pokemongo.com/es-MX/news/dia-de-muertos-2026'));
 assert.match(row.method_en,/Party Challenge/);assert.match(row.method_en,/Timed Research/);
});
test('announced city Location Backgrounds stay separate from the released Cubone Special Background',()=>{
 const event=data.additional_announced_events.find(e=>e.former_background_id==='BG-0280');// merged into BG-0008 on 2026-12-03
 assert.equal(event.start_date,'2026-10-31');assert.equal(event.release_state,'released');assert.equal(event.image_source,data.records.find(r=>r.background_id==='BG-0008').image_source);
 assert.ok(!data.records.find(r=>r.background_id==='BG-0278').pokemon.some(p=>[92,93,94,355].includes(p.dex)));
 for(const id of audit.owner_keep_unchanged_ids)assert.equal(data.records.find(r=>r.background_id===id).release_state,'needs-verification');
 assert.equal(data.complete,false);
});
test('current source additions all map to real records without rewriting historical coverage receipts',()=>{
 for(const source of ['serebii','dittobase']){
  assert.equal(audit.sources[source].removed.length,0);
  for(const row of audit.sources[source].added)assert.ok(data.records.some(r=>r.background_id===row.background_id));
 }
 assert.equal(audit.sources.pokexperience.full_recheck,false);
 // 2026-12-08 merged BG-0257/0258/0259 out of the catalog the 10/28 receipt counted.
 // 2026-12-10 BG-0194 left the released filter when its city celebration start moved it to upcoming.
 const mergedAway=3,leftReleased=1;
 assert.equal(data.records.filter(r=>!['BG-0279','BG-0280','BG-0281','BG-0282','BG-0283','BG-0284','BG-0285','BG-0286','BG-0287','BG-0288','BG-0289','BG-0290'].includes(r.background_id)).length,audit.catalog_records-mergedAway);assert.equal(filterBackgrounds(data.records.filter(r=>!['BG-0212','BG-0213','BG-0214','BG-0280','BG-0283','BG-0284','BG-0285','BG-0286','BG-0287','BG-0288','BG-0289','BG-0290'].includes(r.background_id))).length,audit.released_records-mergedAway-leftReleased);
});

// Owner-supplied Bangkok artwork is a preview; it must never imply release.
test('Bangkok preview is searchable and linked while excluded from released backgrounds',()=>{
 const row=data.records.find(r=>r.background_id==='BG-0279');
 assert.equal(row.release_state,'upcoming');assert.equal(row.region_en,'Thailand');
 assert.ok(!filterBackgrounds(data.records).includes(row));
 assert.ok(filterBackgrounds(data.records,{state:'upcoming',query:'曼谷'}).includes(row));
 assert.ok(filterBackgrounds(data.records,{state:'upcoming',query:'Bangkok'}).includes(row));
 assert.match(referenceArtwork(row,refs),/pokexciting-bangkok-preview\.png$/);
 assert.deepEqual(row.related_product_ids,['8d58e354-cc8c-4e2c-a5dd-3ce744b312df']);
 assert.match(row.artwork_note_en,/not an in-game catch/);
 assert.ok(!data.additional_announced_events.some(r=>r.name_en==='PokéXciting Bangkok'));
});
