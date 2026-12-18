import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const css = read('site-refresh.css');

test('long price placeholders get two flexible input tracks without squeezing the stock checkbox', () => {
 const selector = 'body.shop-page:is(:lang(vi),:lang(id),:lang(es),:lang(pt)) .offer-filters';
 const first = css.indexOf(selector);
 assert.ok(first > css.indexOf('auto 23% auto 23%'));
 assert.match(css.slice(first), /^.*?\{\s*grid-template-columns:auto minmax\(0,1fr\) auto minmax\(0,1fr\)/);
 assert.ok(css.includes(selector + ' label{grid-column:1/-1;justify-self:start}'));
});

test('compact homepage includes a 375 × 667 viewport and keeps the purchase CTA above the badge', () => {
 assert.match(css, /@media\(max-width:600px\) and \(max-height:700px\)\{\s*\.hero-banner \.hero-frame\{max-height:24svh\}\s*body\.landing-page \.hero-banner \.hero-badge\{order:1\}/);
});

test('integrated catalog hooks up the sticky price without replacing suggestions or URL sync', () => {
 const js = read('storefront.mjs');
 assert.match(js, /watchDetailPrice\(\$\('detailDialog'\),\$\('detailPrice'\)\)/);
 assert.match(js, /dialog\.classList\.remove\('price-away'\);replaceCatalogUrl\(detailViewUrl\(location\.href,p\.id\)\);if\(!dialog\.open\)dialog\.showModal\(\)/);
 assert.match(js,/appendSearchSuggestions\(empty,offersNow,list\.length\)/);
 assert.match(js,/appendShowAll\(empty\)/);
 assert.match(read('home-refresh.mjs'),/searchParam\.schedule/);
});
