import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {collectActivityEvents,activityState} from '../activity-feed-service.mjs';
const data=JSON.parse(fs.readFileSync(new URL('../data/backgrounds.json',import.meta.url)));
test('catalog preview artwork stays a preview and does not promote evolution to a direct encounter',()=>{
 const ana=data.records.find(r=>r.background_id==='BG-0287');
 const champions=data.records.find(r=>r.background_id==='BG-0288');
 assert.equal(ana.release_state,'released');assert.equal(champions.release_state,'released');
 for(const r of [ana,champions]){
  assert.equal(r.artwork_status,'catalogued-preview');
  assert.match(r.image_source,/pokexperience\.com/);assert.match(r.activity.uncertainty_en,/not evidence of an actual player acquisition/);
  assert.equal(r.activity.remote_background.basis,'pending');
 }
 assert.deepEqual(ana.related_product_ids,[]);assert.equal(champions.related_product_ids.length,32); // 2026-12-17: Champion Background products linked
 const r=data.records.find(r=>r.background_id==='BG-0287');assert.deepEqual(r.pokemon.map(p=>p.dex),[7]);assert.deepEqual(r.evolved_pokemon.map(p=>p.dex),[8,9]);
 const g=data.records.find(r=>r.background_id==='BG-0285');assert.equal(g.release_state,'released');assert.equal(g.start_date,'2026-11-13');
});
test('Inteleon updates the existing preview once and keeps main battles separate from the midnight bonus and remote cap window',()=>{
 const events=collectActivityEvents(data),rows=events.filter(e=>e.event_id==='season-25-2026-12-05');assert.equal(rows.length,1);
 const r=rows[0];assert.equal(r.activity.schedule.start,'2026-12-05T14:00');assert.equal(r.activity.schedule.end,'2026-12-05T17:00');
 assert.equal(activityState(r,Date.parse('2026-12-05T05:59Z')).status,'upcoming');assert.equal(activityState(r,Date.parse('2026-12-05T06:00Z')).status,'in_progress');assert.equal(activityState(r,Date.parse('2026-12-05T09:00Z')).status,'ended');
 assert.equal(r.pokemon[0].dex,818);assert.match(r.pokemon[0].name_en,/Gigantamax/);assert.deepEqual(r.background_ids,[]);
 assert.equal(r.activity.remote_participation.basis,'pending');assert.equal(r.activity.remote_background.basis,'pending');
});
