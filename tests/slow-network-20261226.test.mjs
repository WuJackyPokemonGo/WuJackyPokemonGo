// JHQ-1225-107：慢手機、載入失敗、無障礙。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadCatalogWithFallback,loadCurrentCatalog,loadPublicCatalog,CATALOG_SNAPSHOT_URL} from '../storefront-service.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const reply=(d,status=200)=>new Response(JSON.stringify(d),{status}),wait=ms=>new Promise(r=>setTimeout(r,ms));
const item=(id,name='live')=>({id:'p'+id,name,aliases:[],tags:[],images:[],price:100});
const file={generated_at:'2026-12-01T00:00:00Z',source_version:'0'.repeat(32),products:Array.from({length:355},(_,i)=>item(i,'backup'))};

test('活動快訊：同一個時區只建立一次時間格式器',async()=>{
 const Real=Intl.DateTimeFormat;let made=0;
 Intl.DateTimeFormat=function(...a){made++;return new Real(...a)};
 try{const m=await import('../activity-feed-service.mjs?count');const feed=JSON.parse(read('data/activity-feed.json'));
  for(let i=0;i<3;i++)for(const e of feed.events)m.eventGroup(e);
  const zones=new Set(feed.events.map(e=>e.timezone||e.time_zone).filter(Boolean)).size;assert.ok(made>0&&made<=Math.max(zones,1)+12,'建立 '+made+' 次');
 }finally{Intl.DateTimeFormat=Real}
});

test('資料庫一直沒回應：先給備份，最後讀到最新資料再換上',async()=>{
 const seen=[];let slow=true;
 const f=async(url,o)=>{url=String(url);if(url===CATALOG_SNAPSHOT_URL)return reply(file);if(slow){slow=false;await wait(80);return reply({catalog:'a'.repeat(32),overrides:'b'.repeat(32)})}return reply(JSON.parse(o.body).p_offset?[]:[item(1)])};
 const r=await loadCatalogWithFallback(f,{waitMs:20,onBackup:b=>seen.push([b.snapshotAt,b.products[0].name])});
 assert.deepEqual(seen,[['2026-12-01T00:00:00Z','backup']],'備份只給一次，而且帶備份時間（備份時間＝暫停下單）');
 assert.equal(r.snapshotAt,null);assert.equal(r.products[0].name,'live');
});
test('資料庫有在回應：慢一點也不先給備份；備份檔壞掉就不給',async()=>{
 let shown=0;const steady=async(url,o)=>{url=String(url);if(url===CATALOG_SNAPSHOT_URL)return reply(file);await wait(30);return url.endsWith('version')?reply({catalog:'a',overrides:'b'}):reply(JSON.parse(o.body).p_offset<100?Array.from({length:100},(_,i)=>item(i)):[])};
 await loadCatalogWithFallback(steady,{waitMs:60,onBackup:()=>shown++});assert.equal(shown,0);
 const broken=async url=>{if(String(url)===CATALOG_SNAPSHOT_URL)return reply({products:[{id:1}]});await wait(30);throw Error('down')};
 await assert.rejects(loadCatalogWithFallback(broken,{waitMs:5,onBackup:()=>shown++}));assert.equal(shown,0);
});
test('結帳讀商品不會拿到過期備份',async()=>{
 const f=async url=>{if(String(url)===CATALOG_SNAPSHOT_URL)return reply(file);throw Error('down')};
 await assert.rejects(loadCurrentCatalog(f));assert.ok(!read('checkout.mjs').includes('onBackup'));
});
test('商品分批：先給第一批，其餘同時讀，順序和件數不變',async()=>{
 let open=0,most=0,first=null;const all=Array.from({length:355},(_,i)=>item(i)),calls=[];
 const f=async(url,o)=>{const at=JSON.parse(o.body).p_offset;calls.push(at);open++;most=Math.max(most,open);await wait(at===100?40:10);open--;return reply(all.slice(at,at+100))};
 const rows=await loadPublicCatalog(f,{expected:355,onFirst:r=>{first=r.length;assert.deepEqual(calls,[0])}});
 assert.equal(first,100);assert.equal(most,3);assert.deepEqual(calls,[0,100,200,300]);assert.deepEqual(rows.map(p=>p.id),all.map(p=>p.id));
 for(const expected of [0,100,undefined])assert.equal((await loadPublicCatalog(f,{expected})).length,355,'備份件數不準也要讀完');
 assert.equal((await loadPublicCatalog(async(u,o)=>reply(all.slice(0,300).slice(JSON.parse(o.body).p_offset).slice(0,100)),{expected:300})).length,300,'剛好整批');
});

test('商品頁只讀小對照檔，每個背景的名稱、圖片、商品都和圖鑑一致；後台新連的商品也對得到',async()=>{
 const full=JSON.parse(read('data/backgrounds.json')),small=JSON.parse(read('data/product-backgrounds.json'));
 assert.ok(read('data/product-backgrounds.json').length*10<read('data/backgrounds.json').length);
 assert.deepEqual(small.redirects,full.redirects);
 assert.deepEqual(small.records,full.records.map(r=>Object.fromEntries(['background_id','name_zh','name_en','image_source','related_product_ids'].filter(k=>r[k]?.length).map(k=>[k,r[k]]))),'改了 backgrounds.json 要重新 npm run build');
 const {loadBackgroundRecords,backgroundsForProduct}=await import('../product-backgrounds.mjs'),other=full.records.find(r=>!r.related_product_ids?.length),urls=[];
 const rows=await loadBackgroundRecords(async url=>{url=String(url);urls.push(url);if(url.startsWith('data/product-backgrounds'))return reply(small);if(url.startsWith('data/')||url.endsWith('version'))return reply({},404);return reply([{background_id:other.background_id,is_visible:true,fields:['related_product_ids'],record:{related_product_ids:['WJ-X']}}])});
 assert.ok(!urls.some(u=>u.startsWith('data/backgrounds.json')));assert.equal(backgroundsForProduct(rows,'WJ-X')[0].name_zh,other.name_zh);
 const id=full.records.find(r=>r.related_product_ids?.length).related_product_ids[0];assert.deepEqual(backgroundsForProduct(rows,id),backgroundsForProduct(full.records,id));
});

test('主程式載不到：七個頁面都有說明、重新載入、LINE、Email，LINE 不靠程式也能按',()=>{
 for(const f of ['index','shop','backgrounds','map','account','checkout','checkout-review']){const h=read(f+'.html');
  assert.match(h,/<script type="module" src="assets\/\w+\.bundle\.js\?v=\w+" onerror="wjLoadFailed\(\)">/,f);
  const fn=h.match(/function wjLoadFailed\(\)\{.*?<\/script>/s)[0];for(const x of ['location.reload()','https://lin.ee/ZN3AanG','mailto:service@wujacky.com'])assert.ok(fn.includes(x),f+x);
  for(const a of h.match(/<a\b[^>]*(?:data-contact-line|id="lineLink"|id="otherLine")[^>]*>/g))assert.ok(a.includes('href="https://lin.ee/ZN3AanG"')&&!a.includes('aria-disabled'),f+a)}
});
test('每個視窗都有名稱，而且名稱指到存在的元素',()=>{
 for(const f of ['shop','backgrounds','map','checkout','checkout-review']){const h=read(f+'.html');for(const d of h.match(/<dialog\b[^>]*>/g)){const id=d.match(/aria-labelledby="([^"]+)"/)?.[1];assert.ok(id&&h.split('id="'+id+'"').length===2,f+d)}}
});
test('會員頁：會員資料和訂單共用 20 秒',async()=>{
 const js=read('account.mjs');assert.match(js,/until=Date\.now\(\)\+20000/);assert.match(js,/checkout\.myOrders\(\{timeout:left\(\)\}\)/);
 const {createCheckoutService}=await import('../checkout-service.mjs');const box={getItem:()=>null,setItem(){},removeItem(){}};
 const s=createCheckoutService({session:box,local:box,fetcher:(u,o)=>new Promise((_,no)=>{const t=setTimeout(()=>no(Error('太久')),3000);o.signal.addEventListener('abort',()=>{clearTimeout(t);no(o.signal.reason)})})});
 const at=Date.now();await assert.rejects(s.myOrders({timeout:30}),e=>e.code==='connection');assert.ok(Date.now()-at<1500);
});
test('樣式：代用封面詳情不蓋掉深色底；圖鑑詳情按鈕字放大會換行；橫向手機購買列一列',()=>{
 assert.match(read('backgrounds.css'),/#detailImage \.picture:not\(\.reference-cover\)\{background:#f5eccf\}/);
 const css=read('site-refresh.css');assert.match(css,/#backgroundDialog \.dialog-actions\{display:flex!important;flex-wrap:wrap/);assert.match(css,/@media\(max-height:500px\) and \(max-width:1024px\)\{\s*body #detailDialog \.actions\{flex-wrap:nowrap/);
});
