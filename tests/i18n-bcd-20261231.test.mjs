import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {matchesSearchText} from '../search-text.mjs';
import {filterBackgrounds,backgroundMatch} from '../backgrounds-service.mjs';
import {localProductName} from '../product-local-names.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const rows=JSON.parse(read('data/backgrounds.json')).records,products=JSON.parse(read('tests/fixtures/catalog-snapshot.json')).products;
const hits=q=>products.filter(p=>matchesSearchText([p.name,p.name_en,...p.aliases],q)),find=q=>filterBackgrounds(rows,{query:q,state:'all'}).map(r=>r.background_id);

test('背景用官方中文名，舊名仍找得到同一筆',()=>{
 for(const [id,name,old] of [['BG-0225','交疊的命運','重重命運'],['BG-0230','強大與極致','力量與大師'],['BG-0201','城市狩獵 - 波士頓','城市冒險']]){
  assert.equal(rows.find(r=>r.background_id===id).name_zh,name);
  assert.ok(find(name).includes(id),name);assert.deepEqual(find(old),[id],old);
 }
 assert.ok(!rows.some(r=>/城市冒險/.test(r.series_zh)));
});
test('「背卡」「特別背卡」搜得到，「聯名背卡」照舊不對應',()=>{
 assert.ok(hits('背卡').length>=hits('背景').length&&hits('特別背卡').length>=hits('特殊背景').length&&hits('特別背卡').length>0);
 assert.ok(hits('皮卡丘 背卡').every(p=>/皮卡丘|pikachu/i.test([p.name,p.name_en,...p.aliases].join())));
 assert.equal(hits('聯名背卡').length,0);
 assert.equal(find('背卡').length,rows.length);
 assert.deepEqual(new Set(find('特別背卡')),new Set(rows.filter(r=>r.type==='special').map(r=>r.background_id)));
 assert.ok(!rows.some(r=>backgroundMatch(r,'聯名背卡')));
 assert.deepEqual(find('交疊的命運 特別背卡'),['BG-0225']);
});
test('印尼文 Bersinar 等於搜色違',()=>{assert.deepEqual(hits('Bersinar').map(p=>p.sku),products.filter(p=>['shiny','色違'].some(q=>matchesSearchText([p.name,p.name_en,...p.aliases],q))).map(p=>p.sku));assert.ok(hits('bersinar').length>0)});
test('新的英文品名在日文、韓文讀得通',()=>{
 const t=(n,l)=>localProductName(n,l);
 assert.equal(t('Eevee - Delightful Days (8 Evolutions) (July 2025)','ja'),'イーブイ - 楽しい日々（進化8種）（2025年7月）');
 assert.equal(t('Eevee - Delightful Days (8 Evolutions) (July 2025)','ko'),'이브이 - 즐거운 날들 (진화 8종) (2025년 7월)');
 assert.match(t('Pikachu (Saree) - India Festival of Lights 2026 (Animated Fireworks)','ja'),/サリー.*動く花火/);
 assert.match(t('Pikachu (Kurta) - India Festival of Lights 2026 (Animated Fireworks)','ko'),/쿠르타.*움직이는 불꽃놀이/);
});
test('同一時間只有一個活動時用單數；七種語言都有',()=>{
 assert.match(read('landing.mjs'),/counts\.live===1\?'目前 1 個活動進行中'/);
 assert.match(read('storefront-locale.mjs'),/'目前 1 個活動進行中':'1 event in progress'/);
 const s=read('storefront-translations.mjs');for(const x of ['1 evento en curso','1 evento em andamento','Pembayaran, pengiriman, garansi','Nộp tiền không cần thẻ','ฝากเงินแบบไม่ใช้บัตร','Setor tunai tanpa kartu','품절 임박'])assert.ok(s.includes(x),x);
 assert.ok(!/Nộp tiền không thẻ|재고 부족|최저가|최고가|Riset Berwaktu|Pase GO/i.test(s+read("backgrounds-translations.mjs")));
});
test('購買須知的導覽標籤跟著頁面語言',()=>{const h=read('guide.html');assert.match(h,/data-label-en="Site navigation"/);assert.match(h,/data-label-en="On this page"/);assert.match(read('guide.mjs'),/setAttribute\('aria-label',locale==='zh'/)});
test('商品英文名 SQL 只列 4 件，且和官方名稱那份不重疊',()=>{
 const plan=f=>JSON.parse(read('supabase/review/'+f+'.sql').split('$j$')[1]),a=plan('product-names-en'),b=plan('product-official-names').map(x=>x.sku);
 assert.deepEqual(a.map(x=>x.sku),['WJ-0047','WJ-0079','WJ-0112','WJ-0115']);assert.ok(a.every(x=>!b.includes(x.sku)&&x.en0!==x.en1&&products.find(p=>p.sku===x.sku)?.id===x.id));
});
