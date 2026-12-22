import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {activityWindows,activityState} from '../activity-feed-service.mjs';
const d=JSON.parse(readFileSync(new URL('../data/backgrounds.json',import.meta.url)));
test('Jakarta background has only the on-site costume and correct daily Taiwan windows',()=>{
 const r=d.records.find(r=>r.background_id==='BG-0289');
 assert.equal(r.release_state,'released');assert.equal(r.image_source,null);assert.deepEqual(r.pokemon.map(p=>p.dex),[25]);assert.deepEqual(r.related_product_ids,['f4931cdc-67fb-4e97-b984-5d3b8e881991','46068077-1e3d-4d83-b7bb-c574cb8cc6af']); // 2026-12-17: WJ-0382/0383
 assert.equal(r.activity.remote_participation.basis,'confirmed');assert.match(r.activity.remote_participation.text_en,/on-site/);
 const w=activityWindows(r);assert.equal(w.length,11);assert.equal(w[0].taiwan,'2026/12/10 11:00 → 2026/12/10 21:00');assert.equal(w.at(-1).taiwan,'2026/12/20 11:00 → 2026/12/20 21:00');
 assert.equal(activityState(r,Date.parse('2026-12-20T13:00Z')).status,'ended');
 assert.equal(d.records.find(r=>r.background_id==='BG-0020').start_date,'2024-09-21');
});
test('the dated raid preview is updated in place and has no invented background',()=>{
 const es=d.additional_announced_events.filter(e=>e.activity?.id==='season-25-2026-12-19');assert.equal(es.length,1);
 const e=es[0];assert.equal(e.activity.schedule.date_only,undefined);assert.deepEqual(e.pokemon.map(p=>p.dex),[25,3,6,9,150]);assert.equal(e.activity.background_type,'unannounced');assert.match(e.activity.conditions_en,/except 14:00–17:00/);assert.match(e.activity.conditions_en,/Dec 18 18:00–Dec 20 17:59 Taiwan/);
});
