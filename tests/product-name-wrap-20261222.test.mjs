// Duet 第 16 題：「（大師球）」不從括號中間斷行。Duet 第 29 題：翻譯鍵不重複。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nameParts} from '../product-name-wrap.mjs';
import {translatedLabel} from '../storefront-translations.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const kept=s=>nameParts(s).filter(p=>p.keep).map(p=>p.text);

test('短括號整組不換行，一個名稱多組括號都適用；英文半形括號不處理',()=>{
 assert.deepEqual(kept('拉帝亞斯-冠軍色背（大師球）'),['（大師球）']);
 assert.deepEqual(kept('腕力（極巨化）*公-紫黑（XXS）'),['（極巨化）','（XXS）']);
 assert.deepEqual(kept('Virizion - Champion Background (Master Ball)'),[]);
 assert.deepEqual(kept('妙蛙種子'),[]);
 assert.deepEqual(kept('皮卡丘（國王）-2026世界錦標賽舊金山背景'),['（國王）','舊金山']);
});

test('太長的括號照舊可以換行，窄卡片不會超出邊界',()=>{
 assert.deepEqual(kept('皮卡丘（Pokémon GO Lab.背景）'),[]);
 assert.deepEqual(kept('酋雷姆（大師球3隻套組）'),[]);
 assert.deepEqual(kept('皮卡丘-動畫地平線（XS・母・大師球）'),['大師球）'],'長括號有分段時只保護最後一段');
});

test('目錄每個商品名稱拆開再接回，文字完全不變',()=>{
 const {products}=JSON.parse(read('tests/fixtures/catalog-snapshot.json'));
 let groups=0;
 for(const p of products)for(const name of [p.name,p.name_en??'']){
  assert.equal(nameParts(name).map(x=>x.text).join(''),name);
  groups+=kept(name).length;
 }
 assert.ok(groups>0,'目錄裡有短括號');
});

test('商品卡、詳情、購物車、追蹤清單、首頁新品都使用 setProductName，樣式設為不換行',()=>{
 const shop=read('storefront.mjs');
 assert.match(shop,/title=setProductName\(button\('',\(\)=>openDetail\(p\),'product-title'\),displayName\(p\)\)/);
 assert.match(shop,/setProductName\(\$\('detailName'\),displayName\(p\)\)/);
 assert.match(shop,/detail\.append\(setProductName\(el\('strong'\),displayName\(p\)\)/);
 assert.match(shop,/info\.append\(setProductName\(el\('strong'\),displayName\(p\)\),/);
 assert.match(read('landing.mjs'),/setProductName\(name,displayName\(p\)\)/);
 assert.match(read('site-refresh.css'),/^\.name-keep\{white-space:nowrap\}$/m);
 for(const page of ['shop.html','index.html'])assert.match(read(page),/site-refresh\.css/);
});

test('背景圖鑑翻譯沒有重複的鍵，「{n} 樣商品在售中」維持原本生效的文字',()=>{
 const seen=new Set(),dup=[];
 for(const m of read('backgrounds-translations.mjs').matchAll(/^\s*(['"])((?:(?!\1).)+)\1\s*:\s*\[/gm)){
  if(seen.has(m[2]))dup.push(m[2]);seen.add(m[2]);
 }
 assert.ok(seen.size>50);
 assert.deepEqual(dup,[]);
 assert.equal(translatedLabel('{n} 樣商品在售中','ja'),'販売中の商品 {n} 件');
 assert.equal(translatedLabel('{n} 樣商品在售中','es'),'{n} productos a la venta');
});

test('用到 setProductName 的頁面都有匯入，打包檔也真的包含它（少了匯入，首頁新品會整區消失）',()=>{
 for(const f of ['storefront.mjs','landing.mjs'])assert.match(read(f),/^import \{setProductName\} from '\.\/product-name-wrap\.mjs';$/m,f);
 for(const f of ['assets/storefront.bundle.js','assets/landing.bundle.js']){const js=read(f);assert.match(js,/name-keep/,f);assert.doesNotMatch(js,/\bsetProductName\b/,f+' 還有未解析的名稱')}
});
