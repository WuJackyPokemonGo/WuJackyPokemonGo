// 平板的商品目錄頁首收起 Email 綠條；手機保留，頁尾 Email 不動。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('只有商品目錄頁、601～1024 寬收起頁首 Email，頁尾 Email 仍在',()=>{
 const css=read('site-refresh.css'),shop=read('shop.html');
 const block=css.split('@media(min-width:601px) and (max-width:1024px){')[1]?.split('\n}')[0]??'';
 assert.match(block,/body\.shop-page \.header-actions>\.header-email\{display:none\}/);
 assert.match(css,/@media\(min-width:601px\) and \(max-width:900px\)\{\n body\.shop-page \.header-actions\{flex:1 1 720px\}/,'收起後不能多折一行');
 // 其他地方只有矮螢幕桌機那一條，而且都只限商品目錄頁
 const hides=css.split('\n').filter(l=>l.includes('.header-email{display:none}'));
 assert.equal(hides.length,2);for(const l of hides)assert.match(l,/^\s*body\.shop-page \.header-actions>\.header-email/);
 assert.match(shop,/<footer[\s\S]*class="email-link" href="mailto:service@wujacky\.com"/);
 assert.match(shop,/<a class="header-email email-link"/);
});
