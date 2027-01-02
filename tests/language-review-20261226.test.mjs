// 外語介面校對（12/26）：付款期限、套組帳號數、官方用語、同一個東西只用一個名字。九種語言仍需母語人士看過。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';
import {additionalLocales as L,translatedLabel as T,singularLabel} from '../storefront-translations.mjs';import {labels,trNumber,listSeparator} from '../storefront-locale.mjs';
import {foreignDeadline} from '../checkout-deadline-text.mjs';import {orderStateNotice} from '../catalog-backup-notice.mjs';import {PAGE_DESCRIPTIONS} from '../page-meta.mjs';import {OG} from '../scripts/build-lang-pages.mjs';import {purchaseRows} from '../purchase-info.mjs';import {bundleDelivery} from '../bundle-info.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),all=l=>[...`${read('storefront-translations.mjs')}\n${read('backgrounds-translations.mjs')}`.matchAll(/^\s*(?:"([^"]+)"|'([^']+)')\s*:\s*\[/gm)].map(m=>T(m[1]??m[2],l)).filter(Boolean);
test('七種語言在進結帳前看到付款期限：數字照結帳設定，讀不到就不寫數字，寫明 8591 和海外不適用',()=>{
 const config={hold_minutes:60,report_grace_minutes:60},seen=new Set();
 for(const l of L){const a=foreignDeadline(config,l),b=foreignDeadline(null,l);assert.match(a,/LINE Pay/);assert.match(a,/8591/);assert.match(a,/1/);assert.match(a,/2/);assert.doesNotMatch(a+b,/[{}]/);assert.doesNotMatch(b.replaceAll('8591',''),/\d/,l);assert.match(b,/8591/);seen.add(a)}
 assert.equal(seen.size,7);assert.match(foreignDeadline(config,'es'),/1 hora .*2 horas/);assert.match(foreignDeadline({hold_minutes:90,report_grace_minutes:30},'ja'),/90 分以内.*2 時間以内/);
 assert.equal((read('storefront.mjs').match(/foreignDeadline\(checkoutConfig,getLocale\(\)\)/g)||[]).length,2,'商品詳情和購物車都有');
 assert.doesNotMatch(read('guide.mjs')+read('order-rules.mjs'),/storefront-locale/,'購買須知不載整本字典');
});
test('套組給幾個帳號：七種語言都有翻譯，數字照原文，📦 保留',()=>{
 const p={name:'測試 4隻套組',description:''},one=bundleDelivery(p,'📦 每隻寶可夢各 1 個帳號'),same=bundleDelivery(p,'📦 所有寶可夢均在同一個帳號內（共 1 個帳號）');
 for(const l of L)for(const note of [one,same,['📦 每隻寶可夢各 1 個帳號','x'],['📦 所有寶可夢均在同一個帳號內（共 1 個帳號）','x']]){const s=trNumber(note,l);assert.notEqual(s,note[1],l+note[0]);assert.match(s,/^📦 /);assert.doesNotMatch(s,/[{}]/);if(note===one||note===same)assert.match(s,/4/)}
 assert.equal(trNumber(one,'zh'),one[0]);assert.equal(trNumber(one,'en'),one[1]);assert.equal(trNumber(['📦 沒看過的寫法 3 個','fallback'],'ja'),'fallback');assert.ok(!trNumber(one.map(x=>x.replace(/^📦\s*/,'')),'ko').startsWith('📦'));
});
test('讀不到結帳設定：說的是「能不能線上結帳」，不會讀成付款沒過',()=>{assert.match(orderStateNotice('error','en'),/whether online checkout is available/);assert.match(orderStateNotice('error','es'),/si el pago en línea está disponible/);assert.doesNotMatch(orderStateNotice('error','es'),/confirmar el pago/);for(const l of ['ja','ko','vi','th','id','pt'])assert.ok(orderStateNotice('error',l).includes('LINE'))});
test('英文不寫 by hand（會看成當面交貨）；風險寫明是買賣帳號；交換的是寶可夢',()=>{
 for(const f of ['checkout.html','checkout-review.html','account.html','guide.html'])assert.doesNotMatch(read(f),/by hand/,f);assert.ok(!Object.values(labels).some(x=>/by hand/.test(x)));
 const rows=purchaseRows({name:'測試',status:'available',price:100,stock_quantity:1,description:''},{buyable:true}),en=k=>rows.find(r=>r.key===k).text[1],zh=k=>rows.find(r=>r.key===k).text[0];assert.match(en('risk'),/buying and selling accounts/);assert.match(en('delivery'),/the Pokémon traded to your own account/);
 for(const l of L)assert.match(T(zh('delivery'),l),/ポケモン|포켓몬|Pokémon|โปเกมอน/,l);
});
test('官方用語：以 pokemongo.com 各語言頁為準',()=>{
 const none=(l,re)=>assert.deepEqual([...all(l),...Object.values(PAGE_DESCRIPTIONS).map(r=>r[2+L.indexOf(l)]),...OG[l]].filter(x=>re.test(x)),[],l);
 none('th',/ฉากหลัง|ชายนี|อุลตร้า|ซื้อทันที/);none('es',/de ubicación|shin(y|ies)/i);none('pt',/localização|Gigantamax|\bshiny/i);none('id',/latar (spesial|khusus|lokasi)/i);none('ko',/이로치|특별 배경|장소 배경/);none('ja',/古の|特別な背景|地点背景/);
 assert.deepEqual(L.map(l=>T('遠古復甦',l)),['過去の残像','과거의 잔상','Ancients Recovered','โบราณหวนคืน','Bayangan Masa Lalu','Restauración ancestral','Retorno Ancestral']);
});
test('庫存不足不說成付款中斷；上限提示寫明是可結帳的件數；按鈕和區塊名稱一致',()=>{
 const keys=[...read('storefront-translations.mjs').matchAll(/^\s*["']([^"']*已停止結帳[^"']*)["']\s*:/gm)].map(m=>m[1]);assert.ok(keys.length>=4);
 for(const k of keys){assert.doesNotMatch(T(k,'es')+(singularLabel(k,'es')||''),/se detuvo el pago/);assert.doesNotMatch(T(k,'pt')+(singularLabel(k,'pt')||''),/pagamento foi interrompido/)}
 const cap='一筆訂單最多 {n} 件，可結帳的商品目前共 {m} 件，請先減少數量再結帳。';for(const [l,re] of [['vi',/có thể thanh toán/],['th',/ชำระเงินได้/],['id',/siap checkout/],['es',/listos para pagar/],['pt',/prontos para pagar/]])assert.match(T(cap,l),re);
 const only=T('只結上面 {n} 件；「需要先處理」的商品會留在購物車。','ja');assert.ok(T('⚠️ 需要先處理（{n} 種商品）','ja').includes(only.match(/「(.+?)」/)[1]));
 for(const k of keys.filter(k=>k.includes('立即購買')))assert.ok(T(k,'th').includes(T('立即購買','th')),k);
 for(const l of L.filter(l=>l!=='ko'))assert.ok(T('交貨時間請看購買須知 ↗',l).includes(T('購買須知 ↗',l).replace(' ↗','')),l);assert.ok(T('交貨時間請看購買須知 ↗','ko').includes('구매 안내'));
});
test('並列符號：中文、日文用頓號，其他用逗號；輪播按鈕九種語言',()=>{assert.deepEqual(['zh','ja','en','ko','th'].map(listSeparator),['、','、',', ',', ',', ']);for(const f of ['all-products.mjs','backgrounds-map.mjs'])assert.match(read(f),/join\(listSeparator\(\)\)/,f);const c=read('region-carousel.mjs');for(const l of ['en',...L])assert.match(c,new RegExp(`\\b${l}: \\['`),l);assert.match(c,/attributeFilter: \['lang'\]/)});
test('活動快訊、圖鑑、地圖、首頁的固定句子不再退回英文',()=>{
 const missing=[];for(const f of ['activity-feed-ui.mjs','backgrounds.mjs','backgrounds-map.mjs','home-refresh.mjs','storefront.mjs','purchase-info.mjs'])for(const m of read(f).matchAll(/\btr(?:f|Count)?\(\s*'([^']+)'\s*,\s*'/g))if(/[\u3400-\u9fff]/.test(m[1]))for(const l of L)if(T(m[1],l)===undefined)missing.push(`${f} ${l} ${m[1]}`);assert.deepEqual(missing,[]);
});
test('翻譯的變數和中文一致；每列七種語言',()=>{for(const f of ['storefront-translations.mjs','backgrounds-translations.mjs'])for(const m of read(f).matchAll(/^\s*(?:"([^"]+)"|'([^']+)')\s*:\s*\[/gm)){const k=m[1]??m[2];if(k===' 等 {n} 款')continue;const v=s=>[...new Set(s.match(/\{\w+\}/g)||[])].sort().join();for(const l of L){assert.ok(T(k,l),`${l} ${k}`);assert.equal(v(T(k,l)),v(k),`${l} ${k}`)}}});
