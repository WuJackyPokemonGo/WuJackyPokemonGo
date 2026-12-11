import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildSharePages} from '../scripts/build-share-pages.mjs';
const data=JSON.parse(readFileSync(new URL('../data/backgrounds.json',import.meta.url)));
const by=id=>data.records.find(r=>r.background_id===id);

test('Road of Legends and the two Mewtwo entries redirect to the kept records',()=>{
 assert.equal(data.records.length,283);
 assert.equal(by('BG-0257'),undefined);assert.equal(by('BG-0258'),undefined);assert.equal(by('BG-0259'),undefined);
 assert.equal(data.redirects['BG-0257'],'BG-0254');
 assert.equal(data.redirects['BG-0258'],'BG-0255');
 assert.equal(data.redirects['BG-0259'],'BG-0255');
 const road=by('BG-0254'),mew=by('BG-0255');
 assert.equal(road.pokemon.length,92);
 assert.equal(road.pokemon.filter(p=>p.dex===649&&/Shock Drive/.test(p.name_en)).length,1);
 assert.deepEqual(road.related_product_ids,['a2897287-4cb1-4c11-8bce-3d2f6d7dba1d','dd9f267b-dcbc-430c-b7d7-0f345d926fdb']);
 assert.equal(road.image_source,'https://pokexperience.com/pokemon-variants/backgrounds/gofest2026global.webp?v=20260816');
 assert.deepEqual(road.pokemon.filter(p=>p.dex===649).map(p=>p.variant_id),['genesect-normal','genesect-douse','genesect-burn','genesect-chill','genesect-shock']);
 assert.equal(mew.pokemon.length,1);assert.equal(mew.pokemon[0].dex,150);assert.equal(mew.pokemon[0].variant_id,'mewtwo');
 assert.match(mew.notes.at(-1),/同一款背景/);assert.match(mew.notes.at(-1),/視覺效果/);
 assert.equal(mew.image_source,'https://pokexperience.com/pokemon-variants/backgrounds/gofest2026mewtwo.webp?v=20260816');
 assert.deepEqual(mew.related_product_ids,[]);
});

test('old share pages forward to the kept background id',()=>{
 const pages=buildSharePages();
 for(const [from,to] of [['BG-0257','BG-0254'],['BG-0258','BG-0255'],['BG-0259','BG-0255']]){
  const html=pages.get(from);
  assert.ok(html,from);
  assert.match(html,new RegExp('backgrounds\\.html\\?background='+to));
  assert.match(html,new RegExp('canonical" href="https://wujacky.com/backgrounds\\.html\\?background='+to));
  assert.doesNotMatch(html,new RegExp('background='+from+'(?:&|")'));
 }
 assert.match(pages.get('BG-0254'),/background=BG-0254/);
 assert.match(pages.get('BG-0255'),/background=BG-0255/);
});

test('floral picnic uses the official Chinese name and Champions is released without new dates',()=>{
 assert.equal(by('BG-0124').name_zh,'台北花伴野餐 2026');
 assert.equal(by('BG-0124').name_en,'Taipei Floral Picnic 2026');
 assert.equal(by('BG-0288').release_state,'released');
 assert.equal(by('BG-0288').start_date,'2026-12-08');assert.equal(by('BG-0288').end_date,'2026-12-14');
 assert.match(by('BG-0288').image_source,/pokemon_champions\.webp/);
 const city={'BG-0192':['2026-10-10','released'],'BG-0193':['2026-11-07','released'],'BG-0194':['2027-01-23','upcoming']};
 for(const [id,[start,state]] of Object.entries(city)){
  const r=by(id);assert.equal(r.start_date,start,id);assert.equal(r.end_date,'2029-09-11',id);assert.equal(r.release_state,state,id);
 }
 assert.equal(by('BG-0231').name_zh,'快樂每一天');
});
