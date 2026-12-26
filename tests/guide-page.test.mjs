import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('guide.html：11 段、順序與錨點固定，未登入也能看（不載入會員或結帳打包檔）',()=>{
 const html=read('guide.html');
 const ids=['flow','mini-ptc','delivery','payment','deadline','guarantee','faq','after-sales','risk','terms','contact'];
 let last=-1;for(const id of ids){const i=html.indexOf(`<section id="${id}"`);assert.ok(i>last,id);last=i}
 assert.doesNotMatch(html,/id="about"|#about|關於 Wu Jacky/,'第 11 段「關於 Wu Jacky」已刪除（2026-12-17 Jacky）');
 assert.match(html,/<section id="contact" class="g-sec"><h2><span>11<\/span>/);
 assert.doesNotMatch(html,/account\.bundle|checkout\.bundle/);
 assert.match(html,/<script type="module" src="assets\/guide\.bundle\.js\?v=h[0-9a-f]{10}"><\/script>/);
});

test('條款只引用設定來源：各段用 data-clauses，完整條款是 all；頁面本身不抄條文',()=>{
 const html=read('guide.html');
 // 對照表（條款 2026-12-12 版 16 條）；條款重新編號時要一起改。
 const want={'mini-ptc':'1,6',delivery:'12,15,16',payment:'9',deadline:'8,10',guarantee:'3,4,5','after-sales':'11,13,14',risk:'2',terms:'all'};
 for(const [id,clauses] of Object.entries(want)){const sec=html.slice(html.indexOf(`<section id="${id}"`));assert.match(sec.slice(0,sec.indexOf('</section>')),new RegExp(`data-clauses="${clauses}"`),id)}
 // 例外：改密碼或 Email 那一題是店家另外的說明，不是條文；下面仍引用第 13、14 條。
 const own=html.replace(/<details id="faq-change-login"[\s\S]*?<\/details>/,m=>{assert.match(m,/data-clauses="13,14"/);return ''});
 assert.doesNotMatch(own,/七天保固|7 天店家保固|20,000 星塵/,'條文不寫死在頁面');
});

test('不承諾未確認的營運政策：沒有交付時數、年資、成交數；不顯示收款帳號',()=>{
 const html=read('guide.html');
 const own=html.replace(/data-en="[^"]*"/g,'');
 assert.doesNotMatch(own,/\d+\s*(～|-|–)\s*\d+\s*(小時|天)|經營\s*\d+\s*年|已交付\s*\d+/);
 const js=read('guide.mjs');
 assert.doesNotMatch(js,/linepay_id|linepay_name|cardless_banks|bank_account/);
});

test('官方聯絡：LINE 與 service@WuJacky.com（mailto 小寫），不公開 Gmail；JS 關閉也有聯絡連結',()=>{
 const html=read('guide.html');
 assert.match(html,/<a class="g-btn alt email-link" href="mailto:service@wujacky\.com">service@WuJacky\.com<\/a>/);
 assert.doesNotMatch(html,/gmail/i);
 assert.match(html,/<noscript>[\s\S]*mailto:service@wujacky\.com[\s\S]*<\/noscript>/);
});

test('guide.mjs：語言只有中英、條文解析、付款方式只列名稱',async()=>{
 const {guideLocale,parseClauses,paymentGroups}=await import('../guide.mjs');
 assert.equal(guideLocale('?lang=zh'),'zh');assert.equal(guideLocale('?lang=ja'),'en');
 assert.equal(guideLocale('', 'en'),'en');assert.equal(guideLocale('',null,['zh-TW']),'zh');assert.equal(guideLocale('',null,['th-TH']),'en');
 const m=parseClauses('1. A｜x\n2. B\n\n12. C');assert.deepEqual([...m.keys()],[1,2,12]);assert.equal(m.get(12),'C');
 const g=paymentGroups({payment_methods:['bank','cardless','cardless2','linepay','paypal']},true);
 assert.deepEqual(g.taiwan,['轉帳／匯款','無卡存款','LINE Pay']);
 assert.equal(g.overseas.length,1);assert.deepEqual(g.overseas[0][1],['PayPal']);
});

test('入口：首頁、商品目錄、商品詳情都連到 guide.html，且帶語言',()=>{
 assert.match(read('index.html'),/<p class="hero-guide"><a href="guide\.html"/);
 const shop=read('shop.html');
 assert.match(shop,/<a class="notice-guide" href="guide\.html">📖 購買須知 ›<\/a>/);
 assert.match(shop,/<a class="browse-guide" href="guide\.html">購買須知 ›<\/a>/);
 assert.match(read('storefront.mjs'),/a\[href\^="guide\.html"\]/);
 assert.match(read('landing.mjs'),/a\[href\^="guide\.html"\]/);
});
