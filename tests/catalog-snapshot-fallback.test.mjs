import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadCatalogWithFallback,CATALOG_SNAPSHOT_URL} from '../storefront-service.mjs';

const product={id:'p1',name:'測試商品',aliases:[],tags:[],images:[]};
const json=(body,status=200)=>({ok:status<400,status,json:async()=>body});

test('uses live Supabase data when available',async()=>{
 const r=await loadCatalogWithFallback(async url=>url===CATALOG_SNAPSHOT_URL?json({}):json([product]));
 assert.equal(r.snapshotAt,null);assert.equal(r.products[0].id,'p1');
});
test('falls back to the published snapshot when Supabase refuses (402 quota restriction)',async()=>{
 const r=await loadCatalogWithFallback(async url=>url===CATALOG_SNAPSHOT_URL?json({generated_at:'2026-11-25T10:00:00Z',products:[product]}):json({message:'quota'},402));
 assert.equal(r.snapshotAt,'2026-11-25T10:00:00Z');assert.equal(r.products.length,1);
});
test('still reports the original error when the snapshot is missing or invalid',async()=>{
 await assert.rejects(loadCatalogWithFallback(async url=>url===CATALOG_SNAPSHOT_URL?json({},404):json({},402)),/暫時無法讀取/);
 await assert.rejects(loadCatalogWithFallback(async url=>url===CATALOG_SNAPSHOT_URL?json({generated_at:'x',products:[{id:1}]}):json({},402)),/暫時無法讀取/);
});
test('published snapshot is valid public catalog data',()=>{
 const data=JSON.parse(readFileSync(new URL('../data/catalog-snapshot.json',import.meta.url),'utf8'));
 assert.ok(data.products.length>100);assert.ok(!Number.isNaN(Date.parse(data.generated_at)));
 for(const p of data.products)assert.ok(typeof p.id==='string'&&Array.isArray(p.images));
});
test('storefront uses the fallback loader and tells customers when showing the backup',()=>{
 const src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8');
 assert.match(src,/await loadCatalogWithFallback\(fetch,\{onFirst:/);assert.match(src,/catalogBackupNotice\(/);
});
test('catalog backup notice: 9 languages, says live data failed, never says ordering is paused (Jacky 12/14)',async()=>{
 const {catalogBackupNotice,NOTICE_LANGS}=await import('../catalog-backup-notice.mjs');
 const iso='2026-11-28T11:25:20Z',opt={timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 const at=lang=>new Date(iso).toLocaleString(lang==='zh'?'zh-Hant':lang,opt);
 assert.equal(catalogBackupNotice(iso,'zh'),`目前無法取得最新商品資料，暫時顯示備份內容（${at('zh')}）。如需購買，請透過 LINE 聯絡。`);
 assert.equal(catalogBackupNotice(iso,'en'),`We can't load the latest product data right now, so a backup copy is shown (${at('en')}). To buy, please contact us on LINE.`);
 assert.deepEqual(NOTICE_LANGS.sort(),['en','es','id','ja','ko','pt','th','vi','zh']);
 const seen=new Set();
 for(const lang of NOTICE_LANGS){const text=catalogBackupNotice(iso,lang);assert.ok(text.includes(at(lang)),lang);assert.match(text,/LINE/,lang);assert.doesNotMatch(text,/暫停|paused|一時停止|일시 중지|tạm dừng|ชั่วคราว.*ปิด|dijeda|pausad/i,lang);seen.add(text)}
 assert.equal(seen.size,9,'each language has its own sentence');
 assert.doesNotMatch(catalogBackupNotice(iso,'en'),/[\u3400-\u9fff]/);
});
test('order state notice separates owner pause from load failure in 9 languages',async()=>{
 const {orderStateNotice,NOTICE_LANGS}=await import('../catalog-backup-notice.mjs');
 assert.equal(orderStateNotice('paused','zh'),'目前暫停自助下單，請先透過官方 LINE 洽購。');
 assert.match(orderStateNotice('error','zh'),/暫時無法確認/);assert.doesNotMatch(orderStateNotice('error','zh'),/暫停/);
 assert.equal(orderStateNotice('open','zh'),'');assert.equal(orderStateNotice('loading','zh'),'');
 for(const lang of NOTICE_LANGS){assert.ok(orderStateNotice('paused',lang));assert.ok(orderStateNotice('error',lang));assert.equal(new Set(['paused','error','checking'].map(k=>orderStateNotice(k,lang))).size,3);assert.notEqual(orderStateNotice('paused',lang),orderStateNotice('error',lang))}
 const src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8');
 // 備份模式或結帳開啟時不顯示暫停／失敗訊息，避免「支援自助結帳」與「暫停」並存。
 assert.match(src,/live=catalogReady&&snapshotAt===null,state=!live\?'':entryBehind&&!entryRetry\.done\(\)\?'checking':checkoutOpen\?'':entryBehind\?'error':checkoutState,/);
});

test('background atlas keeps working when Supabase refuses: overrides and product links fall back',async()=>{
 const {loadPublicBackgroundOverrides,OVERRIDES_SNAPSHOT_URL}=await import('../backgrounds-admin-service.mjs');
 const snap={generated_at:'2026-11-26T00:00:00Z',overrides:{'BG-0001':{background_id:'BG-0001'}}};
 assert.deepEqual(await loadPublicBackgroundOverrides(async url=>url===OVERRIDES_SNAPSHOT_URL?json(snap):json({},402)),snap.overrides);
 assert.deepEqual(await loadPublicBackgroundOverrides(async()=>json({},402)),{},'no snapshot: base catalog still shows');
 const atlas=readFileSync(new URL('../backgrounds.mjs',import.meta.url),'utf8'),links=readFileSync(new URL('../product-backgrounds.mjs',import.meta.url),'utf8');
 assert.match(atlas,/loadPublicBackgroundOverrides\(\)/);assert.match(atlas,/loadCatalogWithFallback\(\)/);assert.doesNotMatch(atlas,/loadPublicCatalog\(/);
 assert.match(links,/loadPublicBackgroundOverrides\(/);
 const published=JSON.parse(readFileSync(new URL('../data/background-overrides-snapshot.json',import.meta.url),'utf8'));
 assert.equal(typeof published.overrides,'object');
});

test('snapshot keeps generated_at for data changes and refreshes checked_at at most every 3 hours',async()=>{
 const {nextSnapshot,HEARTBEAT_MS}=await import('../scripts/catalog-snapshot-core.mjs');
 const p=[{id:'p1',name:'A',aliases:[],tags:[],images:[]}],t0=new Date('2026-11-28T00:00:00Z');
 const first=nextSnapshot(null,p,t0);assert.equal(first.generated_at,t0.toISOString());assert.equal(first.checked_at,t0.toISOString());
 assert.equal(nextSnapshot(first,p,new Date(t0.getTime()+HEARTBEAT_MS-1)),null,'unchanged and recently checked: no write');
 const beat=nextSnapshot(first,p,new Date(t0.getTime()+HEARTBEAT_MS));assert.equal(beat.generated_at,first.generated_at);assert.notEqual(beat.checked_at,first.checked_at);
 const legacy=nextSnapshot({generated_at:'2026-11-27T07:04:59.233Z',products:p},p,t0);assert.equal(legacy.generated_at,'2026-11-27T07:04:59.233Z');assert.equal(legacy.checked_at,t0.toISOString());
 const changed=nextSnapshot(beat,[{...p[0],name:'B'}],new Date(t0.getTime()+HEARTBEAT_MS+1));assert.equal(changed.generated_at,changed.checked_at);
});
test('shop fallback shows the last confirmation time when the snapshot has one',async()=>{
 const {loadCatalogWithFallback}=await import('../storefront-service.mjs');
 const products=[{id:'p1',name:'A',aliases:[],tags:[],images:[]}];
 const fetcher=async url=>String(url).includes('supabase')?new Response('',{status:402}):new Response(JSON.stringify({generated_at:'2026-11-27T07:00:00Z',checked_at:'2026-11-28T09:00:00Z',products}),{status:200});
 assert.equal((await loadCatalogWithFallback(fetcher)).snapshotAt,'2026-11-28T09:00:00Z');
});

test('backup mode shows a banner right under the header with the paused-ordering notice and a LINE link',()=>{
 const html=readFileSync(new URL('../shop.html',import.meta.url),'utf8'),src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8');
 assert.match(html,/<\/header>\n<div id="backupBanner" class="backup-banner wrap" role="alert" hidden><p id="backupBannerText"><\/p><a class="line-link" data-contact-line/);
 assert.match(src,/showBackupBanner\(\)\{const b=\$\('backupBanner'\)/);assert.equal((src.match(/showBackupBanner\(\)/g)||[]).length,4,'defined, used on load, when the wait ends without live data, and on language change');
});

test('backup notice uses the 24-hour clock in every language',async()=>{const {catalogBackupNotice}=await import('../catalog-backup-notice.mjs');for(const lang of ['zh','en','ja','th'])assert.doesNotMatch(catalogBackupNotice('2026-11-28T11:25:20Z',lang),/上午|下午|\bAM\b|\bPM\b/,lang)});

test('egress saver: a snapshot whose fingerprint matches Supabase is used without downloading the catalog',async()=>{
 const {loadCatalogWithFallback,CATALOG_SNAPSHOT_URL}=await import('../storefront-service.mjs');
 const {loadPublicBackgroundOverrides,OVERRIDES_SNAPSHOT_URL}=await import('../backgrounds-admin-service.mjs');
 const V={catalog:'a'.repeat(32),overrides:'b'.repeat(32)},p={id:'p1',name:'A',aliases:[],tags:[],images:[]};
 const make=(snapVersion,ovVersion,live=V)=>{const calls=[];const f=async url=>{url=String(url);calls.push(url);
  if(url.endsWith('storefront_snapshot_version'))return live?json(live):json({},404);
  if(url===CATALOG_SNAPSHOT_URL)return json({generated_at:'2026-12-04T00:00:00Z',source_version:snapVersion,products:[{...p,name:'snap'}]});
  if(url===OVERRIDES_SNAPSHOT_URL)return json({generated_at:'2026-12-04T00:00:00Z',source_version:ovVersion,overrides:{'BG-1':{background_id:'BG-1',from:'snap'}}});
  if(url.endsWith('storefront_catalog'))return json([{...p,name:'live'}]);
  if(url.endsWith('background_catalog_overrides'))return json([{background_id:'BG-1',from:'live'}]);
  throw Error(url)};return {f,calls}};
 let m=make(V.catalog,V.overrides);
 let r=await loadCatalogWithFallback(m.f);assert.equal(r.products[0].name,'snap');assert.equal(r.snapshotAt,null,'current snapshot: no backup banner');
 assert.equal((await loadPublicBackgroundOverrides(m.f))['BG-1'].from,'snap');
 assert.equal(m.calls.filter(u=>u.endsWith('storefront_snapshot_version')).length,1,'one fingerprint call per page');
 assert.ok(!m.calls.some(u=>u.endsWith('storefront_catalog')||u.endsWith('background_catalog_overrides')));
 m=make('c'.repeat(32),'d'.repeat(32));
 r=await loadCatalogWithFallback(m.f);assert.equal(r.products[0].name,'live','snapshot behind: live data');
 assert.equal((await loadPublicBackgroundOverrides(m.f))['BG-1'].from,'live');
 m=make(V.catalog,V.overrides,null);
 assert.equal((await loadCatalogWithFallback(m.f)).products[0].name,'live','fingerprint unavailable: live data');
 m=make(undefined,undefined);
 assert.equal((await loadCatalogWithFallback(m.f)).products[0].name,'live','old snapshot without a fingerprint: live data');
});
test('snapshot stores the Supabase fingerprint and rewrites when only the fingerprint changes',async()=>{
 const {nextSnapshot}=await import('../scripts/catalog-snapshot-core.mjs');
 const p=[{id:'p1',name:'A',aliases:[],tags:[],images:[]}],t0=new Date('2026-12-04T00:00:00Z'),soon=new Date(t0.getTime()+60000);
 const first=nextSnapshot(null,p,t0,'a'.repeat(32));assert.equal(first.source_version,'a'.repeat(32));
 assert.equal(nextSnapshot(first,p,soon,'a'.repeat(32)),null);
 assert.equal(nextSnapshot(first,p,soon,'e'.repeat(32)).source_version,'e'.repeat(32));
 assert.ok(!('source_version' in nextSnapshot(first,p,soon,null)),'fingerprint moved mid-read: none stored, pages read live');
});
test('checkout shows live prices and stock: a snapshot only when it matches Supabase, never the out-of-date backup',()=>{
 const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(src,/loadCurrentCatalog\(\)/);assert.doesNotMatch(src,/loadCatalogWithFallback|snapshotAt/);
});
test('fingerprint is shared briefly, then asked again (atlas refreshes stock every minute)',async()=>{
 const {liveSnapshotVersion}=await import('../snapshot-version.mjs');let n=0;
 const f=async()=>{n++;return json({catalog:'a'.repeat(32),overrides:'b'.repeat(32)})};
 await liveSnapshotVersion(f,1000);await liveSnapshotVersion(f,5000);assert.equal(n,1);
 await liveSnapshotVersion(f,61000);assert.equal(n,2);
});

// 2026-12-12: the checkout page downloaded the full catalogue from Supabase on every visit. It now uses the
// published snapshot when its fingerprint matches Supabase, and never an out-of-date one.
test('checkout catalogue: current snapshot without a download, otherwise live data, never a stale backup',async()=>{
 const {loadCurrentCatalog,CATALOG_SNAPSHOT_URL}=await import('../storefront-service.mjs');
 const V={catalog:'a'.repeat(32),overrides:'b'.repeat(32)},p={id:'p1',name:'A',aliases:[],tags:[],images:[]};
 const make=(snapVersion,liveStatus=200)=>{const calls=[];const f=async url=>{url=String(url);calls.push(url);
  if(url.endsWith('storefront_snapshot_version'))return json(V);
  if(url===CATALOG_SNAPSHOT_URL)return json({generated_at:'2026-12-12T00:00:00Z',source_version:snapVersion,products:[{...p,name:'snap'}]});
  if(url.endsWith('storefront_catalog'))return liveStatus===200?json([{...p,name:'live'}]):json({},liveStatus);
  throw Error(url)};return {f,calls}};
 let m=make(V.catalog);
 assert.equal((await loadCurrentCatalog(m.f))[0].name,'snap');assert.ok(!m.calls.some(u=>u.endsWith('storefront_catalog')),'no full download');
 m=make('c'.repeat(32));
 assert.equal((await loadCurrentCatalog(m.f))[0].name,'live','snapshot behind: live data');
 m=make('c'.repeat(32),402);
 await assert.rejects(loadCurrentCatalog(m.f),'Supabase down and snapshot behind: error, not stale stock');
 const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(src,/service\.call\('config'\),loadCurrentCatalog\(\)/);assert.doesNotMatch(src,/loadPublicCatalog/);
});

test('browse reuses a stale snapshot after live failure without another download',async()=>{
 let calls=0;
 const result=await loadCatalogWithFallback(async url=>{
  if(url!==CATALOG_SNAPSHOT_URL)return json({},503);
  calls++;return json({products:[product],generated_at:'2026-12-01T00:00:00Z'});
 });
 assert.equal(calls,1);
 assert.equal(result.snapshotAt,'2026-12-01T00:00:00Z');
});

test('browse respects long 429 cooldowns and bounds short retries',async()=>{
 for(const seconds of ['60','0']){
  let calls=0;
  const attempt=loadCatalogWithFallback(async url=>{
   if(url!==CATALOG_SNAPSHOT_URL)return json({},503);
   if(++calls===1)return {...json({},429),headers:new Headers({'Retry-After':seconds})};
   return json({products:[product],generated_at:'2026-12-01T00:00:00Z'});
  });
  if(seconds==='60')await assert.rejects(attempt);
  else assert.ok((await attempt).snapshotAt);
  assert.equal(calls,seconds==='60'?1:2);
 }
});

test('availability badge follows numeric stock tone without changing sales status',async()=>{
 const {displayStatus}=await import('../storefront-service.mjs');
 for(const [stock_quantity,expected] of [[0,'sold_out'],[1,'low_stock'],[2,'low_stock'],[3,'available'],[null,'available']]){
  const row=Object.freeze({status:'available',stock_quantity});
  assert.equal(displayStatus(row),expected);
 }
 for(const status of ['inquiry_only','coming_soon','sold_out','low_stock'])assert.equal(displayStatus({status,stock_quantity:1}),status);
});
