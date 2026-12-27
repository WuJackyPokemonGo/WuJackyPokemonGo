import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {queryVariants,searchVariants} from '../search-simplified.mjs';
import {searchMatch,stockLabel} from '../storefront-service.mjs';
import {backgroundMatch} from '../backgrounds-service.mjs';
import {setLocale,trf,trCount} from '../storefront-locale.mjs';
import {buildActivityFeed} from '../activity-feed-service.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const products=JSON.parse(read('tests/fixtures/catalog-snapshot.json')).products,data=JSON.parse(read('data/backgrounds.json'));
const shop=q=>products.filter(p=>searchMatch(p,q)).map(p=>p.id),atlas=q=>data.records.filter(r=>backgroundMatch(r,q)).map(r=>r.background_id);

test('simplified Chinese finds the same products as traditional Chinese',()=>{
 for(const [s,z] of [['色违','色違'],['传说','傳說'],['极巨化','極巨化'],['超极巨化','超極巨化'],['大师球','大師球'],['宝可梦中心','寶可夢中心'],['世界锦标赛','世界錦標賽'],['喷火龙 色违','噴火龍 色違'],['6只套组','6隻套組'],['大师球3只套组','大師球3隻套組']]){
  const want=shop(z);assert.ok(want.length,z);assert.deepEqual(shop(s),want,s);
 }
});
test('simplified Chinese finds the same backgrounds as traditional Chinese',()=>{
 for(const [s,z] of [['极巨化','極巨化'],['宝可梦中心','寶可夢中心'],['城市探险','城市探險'],['爆炸头','爆炸頭'],['台湾','台灣'],['旷野地带','曠野地帶']]){
  const want=atlas(z);assert.ok(want.length,z);assert.deepEqual(atlas(s),want,s);
 }
});
test('traditional names, aliases and English queries are never rewritten',()=>{
 const words=new Set(['十周年','甜冷美后','周年','里','只有','制服','皮卡丘','Shiny Pikachu','WJ-0052','リザードン','리자몽']);
 for(const p of products)for(const w of [p.name,p.name_en,...p.tags??[]])if(w)words.add(w);
 for(const r of data.records)for(const w of [r.name_zh,r.name_en,r.region_zh,...r.search_aliases??[]])if(w)words.add(w);
 for(const w of words)assert.deepEqual(queryVariants(w),[w],w);
});
test('characters shared with traditional Chinese are only tried alongside clear simplified ones',()=>{
 assert.deepEqual(queryVariants('十周年纪念'),['十周年纪念','十周年紀念','十週年紀念']);
 assert.deepEqual(queryVariants('远古复苏'),['远古复苏','遠古復甦']);
 assert.deepEqual(queryVariants('十周年'),['十周年']);
});
test('Spanish and Portuguese use the singular for exactly one',()=>{
 const p=n=>({status:'low_stock',stock_quantity:n,name:'皮卡丘',aliases:[]}),set=n=>({...p(n),name:'三隻套組',deliver_count:3});
 assert.equal(stockLabel(p(1),'es').text,'Queda 1 cuenta');assert.equal(stockLabel(p(2),'es').text,'Quedan 2 cuentas');
 assert.equal(stockLabel(p(1),'pt').text,'Resta 1 conta');assert.equal(stockLabel(p(2),'pt').text,'Restam 2 contas');
 const one='剩餘 {n} 套',en='{n} set(s) left';
 assert.equal(trCount(one,en,1,'es'),'Queda {n} set');assert.equal(trCount(one,en,1,'pt'),'Resta {n} conjunto');
 assert.equal(trCount(one,en,2,'es'),'Quedan {n} sets');assert.equal(trCount(one,en,2,'pt'),'Restam {n} conjuntos');
 for(const l of ['zh','en','ja','ko','vi','th','id'])assert.equal(trCount(one,en,1,l),trCount(one,en,2,l),l);
 try{
  const cart=['🟠 庫存只剩 {n} 套，你選了 {m}','🟠 Only {n} set(s) left; you chose {m}'];
  setLocale('es');assert.equal(trf(...cart,{n:1,m:2}),'🟠 Queda 1 set, elegiste 2');assert.equal(trf(...cart,{n:2,m:3}),'🟠 Quedan 2 sets, elegiste 3');
  setLocale('pt');assert.equal(trf(...cart,{n:1,m:2}),'🟠 Resta 1 conjunto, você escolheu 2');
 }finally{setLocale('zh')}
});
test('background totals count every record once, with upcoming ones listed separately',()=>{
 const live=data.records.filter(r=>r.release_state!=='upcoming');
 for(const k of ['official-event-confirmed','catalog-crosschecked','catalogued-needs-event-check'])assert.equal(data.counts[k],live.filter(r=>r.verification===k).length,k);
 assert.equal(Object.values(data.counts).reduce((a,b)=>a+b,0),data.records.length);
});
test('an event whose linked products are all off the catalog offers no product button',()=>{
 const src=read('activity-feed-ui.mjs');
 assert.match(src,/related_product_ids\.length&&!\(products\.state==='ready'&&!products\.list\.length\)/);
 const bangkok=buildActivityFeed(data).events.find(e=>e.background_ids.includes('BG-0279'));
 assert.ok(bangkok.related_product_ids.length,'連結紀錄保留');
});
test('暗空、暗黑蒼穹（含簡體）和紫黑找到同一批商品，其他搜尋不變',()=>{
 for(const [q,z] of [['暗空','紫黑'],['暗黑蒼穹','紫黑'],['暗黑苍穹','紫黑'],['暗空背景','紫黑背景'],['皮卡丘 暗空','皮卡丘 紫黑'],['暗空 大師球','紫黑 大師球']]){
  const want=shop(z);assert.ok(want.length,z);assert.deepEqual(shop(q),want,q);
 }
 for(const q of ['紫黑','暗','皮卡丘'])assert.deepEqual(searchVariants(q),[q]);
 assert.ok(atlas('暗黑蒼穹').includes('BG-0235'));
});
