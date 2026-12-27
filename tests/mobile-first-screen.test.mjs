import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('home headline is the original one: no extra line under it, also not on pages opened before the change',()=>{
 assert.doesNotMatch(read('index.html'),/hero-what/);assert.match(read('showcase.css'),/\.landing-page :is\([^)]*\.hero-what\)\{display:none\}/);
});
test('phone home buttons are 16px or larger at every width',()=>{
 const css=read('site-refresh.css');assert.match(css,/a\.hero-btn\{[^}]*font-size:16px;line-height:1\.25;white-space:normal/);
 for(const [,size] of css.matchAll(/\.hero-btn(?:\.primary)?\{[^}]*font-size:(\d+)px/g))assert.ok(+size>=16,size);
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
