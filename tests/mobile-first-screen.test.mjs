import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setLocale,t} from '../storefront-locale.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const sub='Pokémon GO 玩家的寶可夢賣場';
test('phone home page says Pokémon GO right under the headline, in nine languages',()=>{
 assert.match(read('index.html'),new RegExp('一次找齊</span></h1>\\s*<p class="hero-sub hero-what">'+sub+'</p>'));
 assert.match(read('site-refresh.css'),/\.hero-banner \.hero-what\{display:none\}\s*@media\(max-width:600px\)\{\s*\.hero-banner \.hero-what\{display:block/);
 const seen=new Set();for(const lang of ['zh','en','ja','ko','vi','th','id','es','pt']){setLocale(lang);const out=t(sub);seen.add(out);
  assert.match(out,/Pokémon GO/,lang);assert.equal(out===sub,lang==='zh',lang);assert.ok(out.length<=50,lang);
  assert.doesNotMatch(out,/官方|official|公式|공식|chính thức|ทางการ|resmi|oficial|保證|庫存|小時/i,lang)}
 assert.equal(seen.size,9,'every language has its own text, no English fallback');setLocale('zh');
});
test('phone catalog notice is one line; wording and guide link are unchanged',()=>{
 const css=read('site-refresh.css');
 assert.match(css,/body\.shop-page #selfOrderNotice span\{position:absolute;width:1px;height:1px/);
 assert.match(read('storefront.css'),/@media \(max-width:600px\) \{[\s\S]*?--pending-notice: 46px;/);
 assert.match(read('shop.html'),/<strong>✅ 支援 24 小時自助結帳<\/strong><span>登入會員後即可結帳，付款後請回報付款資訊。<\/span><a class="notice-guide" href="guide\.html">📖 購買須知 ›<\/a>/);
});
test('long headlines wrap instead of being cut off on phones',()=>{
 assert.match(read('site-refresh.css'),/\.hero-banner \.hero-accent\{display:inline-block;max-width:100%;white-space:normal\}/);
});
