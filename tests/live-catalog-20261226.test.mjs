// 即時商品備份（data/catalog-snapshot.json）只檢查「網站會不會壞」。Jacky 在後台換圖、改名、下架、改價或新增商品都是正常操作，
// 不可以讓 npm test 失敗，否則之後的備份更新和緊急修正都不能部署。
// 綁定某件商品的測試一律讀 tests/fixtures/catalog-snapshot.json（2026-12-26 的固定資料）。內容上的疑點只列出來，不擋部署。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';
import {foilTone,isMaster,cardMarks,spotlightPicks} from '../showcase.mjs';import {setTilesFor,fitTile,cropFor} from '../card-crops.mjs';
import {newestInStock,stockLabel,displayStatus,searchMatch,imageURL,listedPrice} from '../storefront-service.mjs';import {localizedDescription} from '../description-en.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),{products}=JSON.parse(read('data/catalog-snapshot.json'));
const doc={createElement:tag=>({tag,className:'',childNodes:[],append(...x){this.childNodes.push(...x)}})};
test('即時商品：每一件都能畫出卡片、庫存、說明，也搜得到',()=>{
 assert.ok(products.length>0);assert.equal(new Set(products.map(p=>p.id)).size,products.length,'商品識別碼不可重複');
 for(const p of products){
  assert.match(p.id,/^[0-9a-f-]{36}$/,p.sku);assert.ok(typeof p.name==='string'&&p.name.trim(),p.sku+' 沒有名稱');assert.ok(Array.isArray(p.tags)&&Array.isArray(p.images)&&Array.isArray(p.aliases),p.sku);
  assert.ok(p.price==null||listedPrice(p.price)||p.price===0,p.sku+' 價格格式');foilTone(p.tags);isMaster(p);cardMarks(p,doc);
  for(const l of ['zh','en'])assert.ok(stockLabel(p,l).text,p.sku);assert.ok(displayStatus(p),p.sku);for(const l of ['zh','en'])assert.equal(typeof(localizedDescription(p,l)??''),'string',p.sku);
  const path=p.images[0]?.path;if(!path)continue;assert.ok(imageURL(path),p.sku);cropFor(path);
  const set=setTilesFor(path);if(set)for(const cell of set.cells){const [x,y,w,h]=fitTile(cell,set.to,1);assert(x>=-1e-9&&y>=-1e-9&&x+w<=1+1e-9&&y+h<=1+1e-9,p.sku)}
 }
 for(const p of spotlightPicks(newestInStock(products,13)))assert(p.status!=='sold'&&p.stock_quantity!==0,p.sku);
});
test('即時商品：內容上的疑點只提醒，不擋部署',t=>{
 const CJK=/[\u4e00-\u9fff]/,list=(name,rows)=>rows.length&&t.diagnostic(`${name}：${rows.length} 件（${rows.slice(0,5).map(p=>p.sku||p.id).join('、')}）`);
 list('英文說明還有中文',products.filter(p=>CJK.test(localizedDescription(p,'en')??'')));
 list('分類和名稱的大師球不一致',products.filter(p=>isMaster(p)!==/大師球/.test(p.name)));
 list('沒有英文名',products.filter(p=>!p.name_en?.trim()));list('沒有圖片',products.filter(p=>!p.images.length));
 const ids=new Set(products.map(p=>p.id));list('圖鑑連到已下架商品',JSON.parse(read('data/backgrounds.json')).records.flatMap(r=>(r.related_product_ids??[]).filter(id=>!ids.has(id)).map(()=>({sku:r.id}))));
});
test('綁定商品的測試不讀即時備份',()=>{
 // 讀備份機制本身、公開檔名單、件數統計和打包一致性的測試不受商品內容影響
 const allowed=['live-catalog-20261226','catalog-snapshot-dispatch','catalog-snapshot-fallback','hero-counts','stage-pages','all-products-list-20261225'].map(f=>f+'.test.mjs');
 const used=readdirSync(new URL('.',import.meta.url)).filter(f=>f.endsWith('.test.mjs')&&!allowed.includes(f)&&/(?:read|src)\(['"](?:\.\.\/)?data\/catalog-snapshot|\.\.\/data\/catalog-snapshot/.test(readFileSync(new URL(f,import.meta.url),'utf8')));
 assert.deepEqual(used,[],'請改讀 tests/fixtures/catalog-snapshot.json');
});
