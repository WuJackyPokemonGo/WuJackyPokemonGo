// 第二波 SEO（12/16）：購買須知進 sitemap 與 hreflang；首頁 Organization／WebSite 結構化資料只用已公開資訊。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
test('購買須知：sitemap 中英各一筆，頁面有 zh-Hant／en／x-default 與 OG',async()=>{
 const xml=await read('sitemap.xml');for(const l of ['zh','en'])assert.ok(xml.includes(`<loc>https://wujacky.com/guide.html?lang=${l}</loc>`),l);
 assert.doesNotMatch(xml,/guide\.html\?lang=ja/,'日泰文未完成前不列');
 const html=await read('guide.html');
 for(const [h,u] of [['zh-Hant','guide.html?lang=zh'],['en','guide.html?lang=en'],['x-default','guide.html']])assert.ok(html.includes(`<link rel="alternate" hreflang="${h}" href="https://wujacky.com/${u}">`),h);
 assert.match(html,/<meta property="og:image" content="https:\/\/wujacky\.com\/assets\/og\/store\.jpg/);
});
test('首頁結構化資料：JSON 合法、只有店名／網址／客服信箱，沒有未確認的 sameAs、電話、地址',async()=>{
 const html=await read('index.html');const m=/<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html);assert.ok(m);
 const data=JSON.parse(m[1]);const org=data['@graph'].find(x=>x['@type']==='Organization'),site=data['@graph'].find(x=>x['@type']==='WebSite');
 assert.equal(site.url,'https://wujacky.com/');assert.equal(org.email,'service@wujacky.com');assert.ok(html.includes('mailto:service@wujacky.com'),'信箱已公開在頁面上');
 for(const k of ['sameAs','telephone','address','logo','aggregateRating'])assert.equal(org[k],undefined,k);
});
