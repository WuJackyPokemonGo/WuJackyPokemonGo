import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// 2026-12-17 第九階段 C 組：背景圖鑑商品關聯與 ANA 藍色飛機狀態。
const d=JSON.parse(readFileSync(new URL('../data/backgrounds.json',import.meta.url)));
const c=JSON.parse(readFileSync(new URL('./fixtures/catalog-snapshot.json',import.meta.url)));
const by=id=>d.records.find(r=>r.background_id===id);
const sku=s=>c.products.find(p=>p.sku===s)?.id;
test('Champions background links all 32 Champion Background products, each species on the official raid list',()=>{
 const r=by('BG-0288');const champ=c.products.filter(p=>p.name.includes('冠軍色背'));
 assert.equal(champ.length,32);assert.equal(r.related_product_ids.length,32);
 for(const p of champ)assert.ok(r.related_product_ids.includes(p.id),p.sku);
 const dex=new Set(r.pokemon.map(p=>p.dex));
 for(const p of champ)for(const n of p.dex_numbers??[p.dex])if(n)assert.ok(dex.has(n),p.sku+' #'+n);
});
test('Jakarta background links the Batik Shirt Pikachu products',()=>{
 assert.deepEqual(by('BG-0289').related_product_ids,[sku('WJ-0382'),sku('WJ-0383')]);
});
test('single Professor Willow assistant Pikachu products link to their own team background; the 3-pack keeps all three',()=>{
 const set='58d2177b-dd90-45d8-b94b-350db3c435b4';
 for(const [bg,s] of [['BG-0222','WJ-0263'],['BG-0220','WJ-0264'],['BG-0221','WJ-0265']]){
  const ids=by(bg).related_product_ids;assert.ok(ids.includes(set),bg);assert.ok(ids.includes(sku(s)),bg+' '+s);
  for(const other of ['WJ-0263','WJ-0264','WJ-0265'].filter(x=>x!==s))assert.ok(!ids.includes(sku(other)),bg+' must not link '+other);
 }
});
test('Pyeongchang drops the delisted product and keeps WJ-0082/WJ-0083',()=>{
 assert.deepEqual(by('BG-0084').related_product_ids,[sku('WJ-0082'),sku('WJ-0083')]);
});
test('Blue Pokemon Jet is released from 2026-12-11 but keeps preview artwork caveats',()=>{
 const r=by('BG-0287');assert.equal(r.release_state,'released');assert.equal(r.verification_scope,'acquisition-confirmed-catalog-preview');
 assert.equal(r.artwork_status,'catalogued-preview');assert.ok(!JSON.stringify(r).includes('remains upcoming'));
 assert.equal(d.counts.upcoming,d.records.filter(x=>x.release_state==='upcoming').length);
});
test('PokéXciting Taipei, Singapore and Manila keep the official cross-region stamp rally dates (2026-09-12 to 2029-09-11)',()=>{
 for(const id of ['BG-0192','BG-0193','BG-0194']){const r=by(id);assert.equal(r.start_date,'2026-09-12',id);assert.equal(r.end_date,'2029-09-11',id);assert.equal(r.release_state,'released',id)}
});
