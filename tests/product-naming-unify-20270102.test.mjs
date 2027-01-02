// 2027-01-02 商品命名統一：105 件改名、350 件別名只追加、WJ-0242 整件略過、日韓跟著新英文名。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {localProductName} from '../product-local-names.mjs';
import {productName} from '../storefront-locale.mjs';
import {displayName,withPremierBall,PREMIER_BALL,COSTUME_DISPLAY,WORLDS_2026_COSTUME} from '../product-display-name.mjs';
import {useLocalNames} from '../product-display-name.mjs';

const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const plan=JSON.parse(await read('supabase/review/product-naming-unify-20270102.json'));
const sql=await read('supabase/review/product-naming-unify-20270102.sql');
const verify=await read('supabase/review/product-naming-unify-20270102-verify.sql');
const catalog=JSON.parse(await read('data/catalog-snapshot.json')).products;
const bySku=sku=>catalog.find(p=>p.sku===sku);
// 公開目錄快照在後台隱藏 WJ-0242 之後不再列出這件。SQL 測試仍用 2027-01-02 核准當下的原文，確認遷移不改它。
const skippedWj0242={id:'514f4a2b-2a1f-4251-9aec-ed82b50a106a',sku:'WJ-0242',name:'聖誕節🎄烏波*3 毛辮羊*1  專屬單',name_en:'聖誕節🎄烏波*3 毛辮羊*1  專屬單',aliases:['0831','831','Dark Skies','DM','DS','Dynamax','Female','Shiny','Wooloo','Wooloo (Female)','極巨化','母','毛辮羊','毛辮羊母','紫黑','色違']};

test('計畫：核准改名、別名只追加、待確認與 WJ-0101／0104 不改品名、聖誕品名不改',()=>{
 assert.equal(plan.rename.length,105);
 assert.equal(plan.rename.filter(r=>r.group==='go-72').length,58);
 assert.equal(plan.rename.filter(r=>r.group==='gender').length,30);
 assert.equal(plan.rename.filter(r=>r.group==='premier').length,9);
 assert.equal(plan.rename.filter(r=>r.group==='bundle').length,4);
 assert.equal(plan.rename.filter(r=>r.group==='costume').length,2);
 assert.equal(plan.rename.filter(r=>r.group==='set').length,1);
 assert.equal(plan.rename.filter(r=>r.group==='worlds').length,1);
 assert.deepEqual(plan.bundle_skipped,[]);
 assert.equal(plan.alias_add.length,350);
 assert.deepEqual(plan.not_approved,[]);
 assert.deepEqual(plan.skipped,['WJ-0242']);
 assert.equal(plan.alias_add.some(r=>r.sku==='WJ-0242'),false);
 assert.deepEqual(plan.premier_keep,['WJ-0101','WJ-0104']);
 for(const sku of [...plan.skipped,...plan.premier_keep])assert.equal(plan.rename.some(r=>r.sku===sku),false,sku);
 for(const sku of plan.christmas_already_renamed)assert.equal(plan.rename.some(r=>r.sku===sku),false,sku);
 for(const r of plan.rename){const p=bySku(r.sku);assert.equal(p.name,r.zh0,r.sku);assert.equal(p.name_en,r.en0,r.sku);assert.ok(r.zh1.length<=100&&r.en1.length<=100,r.sku);assert.doesNotMatch(r.zh1,/白球/,r.sku)}
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0105').zh1,'蒼響、藏瑪然特-曠野週2026（紀念球・2隻套組）');
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0147').zh1,'酋雷姆、捷克羅姆、萊希拉姆-曠野地帶2026全球（紀念球・3隻套組）');
 assert.equal(bySku('WJ-0101').name,'蒼響-曠野週2026（紀念球）');
 assert.equal(bySku('WJ-0104').name,'藏瑪然特-曠野週2026（紀念球）');
 for(const sku of ['WJ-0101','WJ-0104','WJ-0105','WJ-0137','WJ-0139','WJ-0141','WJ-0142','WJ-0143','WJ-0144','WJ-0147','WJ-0150']){
  const add=plan.alias_add.find(r=>r.sku===sku).add;
  for(const tok of ['白球','紀念球','Premier Ball'])assert.ok(add.includes(tok),sku+' '+tok);
 }
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0153').zh1,'木守宮、鋁鋼龍等-組合包1（6隻套組）');
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0244').en1,'Treecko & Pikachu - Bundle 2 (4 Pokémon Set)');
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0070').zh1,'皮卡丘（偶像）');
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0071').en1,'Pikachu (Rock Star)');
 for(const [sku,members] of [['WJ-0153',['木守宮','Treecko','鋁鋼龍','Duraludon','水箭龜','Blastoise','組合包','套組','Bundle']],['WJ-0246',['毛辮羊','Wooloo','耿鬼','Gengar','木守宮','Treecko','來悲茶','Sinistea','嗡蝠','Noibat','組合包','套組','Bundle']]]){
  const add=plan.alias_add.find(r=>r.sku===sku).add;for(const tok of members)assert.ok(add.includes(tok),sku+' '+tok);
  for(const [zh] of members.filter(x=>/\p{Script=Han}/u.test(x)&&!['組合包','套組'].includes(x)))assert.ok((bySku(sku).description||'').includes(zh),sku+' description '+zh);
 }
 for(const tok of ['偶像皮卡丘','裝扮','Pop Star Pikachu','Costume'])assert.ok(plan.alias_add.find(r=>r.sku==='WJ-0070').add.includes(tok),tok);
 for(const tok of ['硬搖滾皮卡丘','裝扮','Rock Star Pikachu','Costume'])assert.ok(plan.alias_add.find(r=>r.sku==='WJ-0071').add.includes(tok),tok);
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0019').zh1,'皮卡丘-2026印度色彩節限定背景（2款套組）');
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0019').en1,'Pikachu - Festival of Colors 2026 India Background (2 Costume Set)');
 for(const tok of ['套組','Set'])assert.ok(plan.alias_add.find(r=>r.sku==='WJ-0019').add.includes(tok),tok);
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0249').zh1,'皮卡丘（國王）-2026世界錦標賽舊金山背景');
 assert.equal(plan.rename.find(r=>r.sku==='WJ-0249').en1,'Pikachu (World Championships 2026) - San Francisco Background');
 for(const tok of ['King','Crown','World Championships 2026 Pikachu','Worlds 2026'])assert.ok(plan.alias_add.find(r=>r.sku==='WJ-0249').add.includes(tok),tok);
});

test('新英文名：拿掉開頭 Shiny，日韓仍用官方寶可夢名；Winter Form 不再掉回英文',()=>{
 assert.equal(localProductName('Deerling (Winter Form) - Pyeongchang Winter Festival 2026','ko'),'사철록 (겨울의 모습) - 평창송어축제 2026');
 assert.equal(localProductName('Deerling (Winter Form) - Pyeongchang Winter Festival 2026','ja'),'シキジカ（ふゆのすがた） - Pyeongchang Winter Festival 2026');
 assert.equal(localProductName('Dynamax Machop - Dark Skies (XXS, Male)','ja'),'ダイマックスワンリキー - 紫黒の空（XXS・オス）');
 assert.equal(localProductName('Dynamax Ralts - Dark Skies (Female)','ko'),'다이맥스 랄토스 - 자흑의 하늘 (암컷)');
 for(const r of plan.rename){
  assert.doesNotMatch(r.en1,/^Shiny\b/,r.sku);
  const oldJa=localProductName(r.en0,'ja'),newJa=localProductName(r.en1,'ja');
  const oldKo=localProductName(r.en0,'ko'),newKo=localProductName(r.en1,'ko');
  if(oldJa)assert.ok(newJa,r.sku+' ja');
  if(oldKo)assert.ok(newKo,r.sku+' ko');
  if(newJa)assert.doesNotMatch(newJa,/色違い|\bShiny\b/,r.sku);
  if(newKo)assert.doesNotMatch(newKo,/색이 다른|\bShiny\b/,r.sku);
 }
});

test('越泰印尼西葡畫面用英文名，中文用中文名；紀念球改各語言官方球名',()=>{
 const r=plan.rename.find(x=>x.sku==='WJ-0160');
 const p={name:r.zh1,name_en:r.en1};
 assert.equal(productName(p,'zh'),r.zh1);
 for(const lang of ['en','vi','th','id','es','pt'])assert.equal(productName(p,lang),r.en1,lang);
 const ball=plan.rename.find(x=>x.sku==='WJ-0147');
 const item={name:ball.zh1,name_en:ball.en1};
 assert.equal(displayName(item,'zh'),ball.zh1);
 assert.equal(displayName(item,'en'),ball.en1);
 assert.equal(withPremierBall(ball.en1,'ja'),ball.en1.replace('Premier Ball',PREMIER_BALL.ja));
 for(const lang of ['vi','th','id','es','pt'])assert.equal(displayName(item,lang),ball.en1.replace('Premier Ball',PREMIER_BALL[lang]),lang);
 assert.match(localProductName(ball.en1,'ja'),/プレミアボール/);
 assert.match(localProductName(ball.en1,'ko'),/프리미어볼/);
 useLocalNames(localProductName);
 const pop={name:'皮卡丘（偶像）',name_en:'Pikachu (Pop Star)'};
 assert.equal(displayName(pop,'ja'),'ピカチュウ（アイドル）');
 assert.equal(displayName(pop,'ko'),'피카츄 (아이돌)');
 assert.equal(displayName(pop,'th'),'Pikachu (Pop Star)');
 for(const lang of ['vi','id','es','pt'])assert.equal(displayName(pop,lang),COSTUME_DISPLAY['Pikachu (Pop Star)'][lang],lang);
 assert.equal(localProductName('Treecko, Duraludon & More - Bundle 1 (6 Pokémon Set)','ja'),'キモリ・ジュラルドンなど - Bundle 1（6匹セット）');
 const worlds={name:'皮卡丘（國王）-2026世界錦標賽舊金山背景',name_en:WORLDS_2026_COSTUME.en};
 assert.equal(displayName(worlds,'zh'),worlds.name);
 assert.equal(displayName(worlds,'en'),WORLDS_2026_COSTUME.en);
 assert.equal(displayName(worlds,'ja'),'ワールドチャンピオンシップス 2026「ピカチュウ」 - サンフランシスコ 背景');
 assert.equal(displayName(worlds,'ko'),'WCS 피카츄(2026) - 샌프란시스코 배경');
 assert.equal(displayName(worlds,'vi'),WORLDS_2026_COSTUME.en);
 for(const lang of ['th','id','es','pt'])assert.equal(displayName(worlds,lang),WORLDS_2026_COSTUME[lang],lang);
});

test('SQL：舊名才改、名稱不同就跳過、別名只追加、可重跑、待確認品名不變',async()=>{
 const db=new PGlite();
 await db.exec(`create table products(id uuid primary key,sku text unique,name_zh text,name_en text,aliases text[]);
  create table audit_logs(entity_type text,entity_id text,action text,reason text,before_data jsonb,after_data jsonb);`);
 const rows=bySku('WJ-0242')?catalog:[...catalog,skippedWj0242];
 const rowBySku=sku=>rows.find(p=>p.sku===sku);
 for(const p of rows)await db.query('insert into products values($1,$2,$3,$4,$5)',[p.id,p.sku,p.name,p.name_en,p.aliases||[]]);
 const hold=Object.fromEntries([...plan.skipped,...plan.premier_keep].map(sku=>{const p=rowBySku(sku);return [sku,[p.name,p.name_en]]}));
 const skippedAlias=[...(rowBySku('WJ-0242').aliases||[])];
 const beforeAlias=Object.fromEntries(rows.map(p=>[p.sku,[...(p.aliases||[])]]));
 await db.query("update products set name_zh='店主剛改過' where sku='WJ-0160'");
 await db.exec(sql);
 const skipped=(await db.query("select name_zh,name_en from products where sku='WJ-0160'")).rows[0];
 assert.equal(skipped.name_zh,'店主剛改過');
 const renamed=(await db.query("select name_zh,name_en from products where sku='WJ-0002'")).rows[0];
 assert.equal(renamed.name_en,plan.rename.find(r=>r.sku==='WJ-0002').en1);
 for(const sku of [...plan.skipped,...plan.premier_keep]){const row=(await db.query('select name_zh,name_en from products where sku=$1',[sku])).rows[0];assert.deepEqual([row.name_zh,row.name_en],hold[sku],sku)}
 assert.deepEqual((await db.query("select aliases from products where sku='WJ-0242'")).rows[0].aliases,skippedAlias);
 const premier=(await db.query("select name_zh,name_en from products where sku='WJ-0147'")).rows[0];
 assert.equal(premier.name_zh,'酋雷姆、捷克羅姆、萊希拉姆-曠野地帶2026全球（紀念球・3隻套組）');
 assert.equal(premier.name_en,rowBySku('WJ-0147').name_en);
 const india=(await db.query("select name_zh,name_en,aliases from products where sku='WJ-0019'")).rows[0];
 assert.equal(india.name_zh,'皮卡丘-2026印度色彩節限定背景（2款套組）');
 assert.equal(india.name_en,'Pikachu - Festival of Colors 2026 India Background (2 Costume Set)');
 assert.ok(india.aliases.includes('套組')&&india.aliases.includes('Set'));
 const worlds=(await db.query("select name_zh,name_en,aliases from products where sku='WJ-0249'")).rows[0];
 assert.equal(worlds.name_zh,'皮卡丘（國王）-2026世界錦標賽舊金山背景');
 assert.equal(worlds.name_en,'Pikachu (World Championships 2026) - San Francisco Background');
 for(const tok of ['King','Crown','World Championships 2026 Pikachu','Worlds 2026'])assert.ok(worlds.aliases.includes(tok),tok);
 for(const row of plan.alias_add){
  const aliases=(await db.query('select aliases from products where sku=$1',[row.sku])).rows[0].aliases;
  for(const tok of beforeAlias[row.sku])assert.ok(aliases.includes(tok),row.sku+' kept '+tok);
  for(const tok of row.add)assert.ok(aliases.includes(tok),row.sku+' added '+tok);
  assert.equal(new Set(aliases).size,aliases.length,row.sku);
 }
 const afterFirst=(await db.query('select sku,name_zh,name_en,aliases from products order by sku')).rows;
 await db.exec(sql);
 assert.deepEqual((await db.query('select sku,name_zh,name_en,aliases from products order by sku')).rows,afterFirst);
 await db.query("update products set name_zh=$1,name_en=$2 where sku='WJ-0160'",[plan.rename.find(r=>r.sku==='WJ-0160').zh0,plan.rename.find(r=>r.sku==='WJ-0160').en0]);
 await db.exec(sql);
 const fixed=(await db.query("select name_zh,name_en from products where sku='WJ-0160'")).rows[0];
 assert.equal(fixed.name_zh,plan.rename.find(r=>r.sku==='WJ-0160').zh1);
 const checks=(await db.query(verify)).rows;assert.deepEqual(checks.filter(r=>!r.ok).map(r=>r.item),[]);
 await db.close();
});
