import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {collectActivityEvents} from '../activity-feed-service.mjs';import {filterBackgrounds,groupBackgroundCards,backgroundArtworkGallery} from '../backgrounds-service.mjs';
const data=JSON.parse(readFileSync(new URL('../data/backgrounds.json',import.meta.url)));const by=id=>data.records.find(r=>r.background_id===id);
// 2026-12-03: owner decided BG-0280 (Día de Muertos 2026) is the same artwork as BG-0008, so it became an event of BG-0008.
const r=data.additional_announced_events.find(e=>e.former_background_id==='BG-0280'),host=by('BG-0008');
test('Mexico owner catches are one Día de Muertos event on the BG-0008 background, with no duplicate record or stock',()=>{
 assert.equal(by('BG-0280'),undefined);assert.equal(data.redirects['BG-0280'],'BG-0008');assert.equal(r.background_id,'BG-0008');assert.deepEqual(r.activity.background_ids,['BG-0008']);
 assert.equal(r.artwork_reuse.background_id,'BG-0008');assert.equal(r.artwork_reuse.basis,'visual-comparison');assert.match(r.artwork_note_zh,/不是新增背景圖樣/);assert.equal(r.release_state,'released');assert.equal(r.type,'location');assert.deepEqual(r.pokemon.map(p=>p.dex),[94,355]);
 for(const dex of [133,94,355])assert.ok(host.pokemon.some(p=>p.dex===dex),String(dex));for(const dex of [356,477])assert.ok(host.evolved_pokemon.some(p=>p.dex===dex&&p.acquisition==='evolution'),String(dex));
 assert.equal(collectActivityEvents(data).filter(e=>e.event_id==='dia-de-muertos-mexico-city-2026').length,1);assert.equal(data.additional_announced_events.filter(e=>e.activity?.id==='dia-de-muertos-mexico-city-2026').length,1);
 assert.ok(filterBackgrounds(data.records).includes(host));for(const id of ['2a8a262f-c19d-4631-ba21-e6a5b5ecafde','7a2408b1-90c3-49d2-8187-8639cc6ff10e'])assert.ok(host.related_product_ids.includes(id),id);assert.deepEqual(r.related_product_ids,[]);
 assert.equal(r.activity.remote_background.basis,'pending');assert.equal(r.activity.schedule.basis,'confirmed');assert.equal(r.activity.artwork_status,'existing');
 assert.equal(by('BG-0213').release_state,'released');assert.ok(by('BG-0213').pokemon.some(p=>p.dex===701));assert.deepEqual(by('BG-0278').pokemon.map(p=>p.dex),[104]);assert.deepEqual(groupBackgroundCards(data.records).filter(c=>c.activity_id).map(c=>c.activity_id),['ancients-recovered']);
});
test('public artwork reuses the existing Mexico City Eevee asset without displaying owner photos',()=>{
 assert.equal(r.owner_evidence.length,2);assert.equal(backgroundArtworkGallery(r,null).length,1);assert.equal(r.image_source,host.image_source);
 assert.ok(r.owner_evidence.every(p=>!p.image_url&&!p.source_url));assert.doesNotMatch(JSON.stringify(data),/-owner\.jpeg/);assert.match(r.artwork_note_zh,/實拍不公開展示/);
});
test('a cloud override saved under a merged-away ID joins the surviving entry instead of reviving a half-empty record',async()=>{
 const {mergeBackgroundOverrides}=await import('../backgrounds-admin-service.mjs');
 const rows=mergeBackgroundOverrides(data.records,{'BG-0280':{background_id:'BG-0280',is_visible:true,fields:['related_product_ids'],record:{related_product_ids:['2a8a262f-c19d-4631-ba21-e6a5b5ecafde','4a1e0064-53f5-4dbe-a632-39d7eb245afa']}}},{redirects:data.redirects});
 assert.equal(rows.length,data.records.length);assert.ok(!rows.some(x=>x.background_id==='BG-0280'));
 const merged=rows.find(x=>x.background_id==='BG-0008');assert.ok(merged.related_product_ids.includes('4a1e0064-53f5-4dbe-a632-39d7eb245afa'));assert.equal(new Set(merged.related_product_ids).size,merged.related_product_ids.length);
});
