import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const src=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
function lum(h){h=h.replace('#','');const c=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]}
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05)};
test('V3 P1-4 對比：Dot axe 10 狀態列出的文字顏色都到 4.5:1',()=>{
 const bg=src('backgrounds.css'),co=src('checkout.css'),gd=src('guide.css');
 const pairs=[
  ['圖鑑代用封面字（.cover-series／.cover-region）',/\.reference-cover\{[^}]*background:(#[0-9a-f]{6});color:(#[0-9a-f]{6})/,bg],
  ['登入／註冊／結帳 --muted（footer、.intro、客服文字）',/--muted:(#[0-9a-f]{6})/,co,'#faf8ef'],
  ['.eyebrow',/\.eyebrow\{color:(#[0-9a-f]{6})/,co,'#faf8ef'],
  ['官方 LINE 按鈕 #lineLink',/\.line-button\{[^}]*background:(#[0-9a-f]{6});color:#fff/,co,'#ffffff'],
  ['須知 LINE 按鈕 .g-line',/\.g-line\{[^}]*background:var\(--line-green,(#[0-9a-f]{6})\)/,gd,'#ffffff'],
 ];
 for(const [name,re,css,other] of pairs){const m=re.exec(css);assert.ok(m,name);const [a,b]=m[2]?[m[1],m[2]]:[m[1],other];assert.ok(ratio(a,b)>=4.5,name+' '+ratio(a,b).toFixed(2))}
 const ev=/\.evidence\{color:(#[0-9a-f]{6})\}/.exec(bg);assert.ok(ratio(ev[1],'#fffefa')>=4.5,'.evidence');
 assert.match(gd,/\.g-btn\.line\{background:var\(--line-green,#05843a\)\}/);
 assert.doesNotMatch(co,/background:#06c755;color:#fff/,'白字不再放在亮綠底上');
});
test('V3 P1-4 圖鑑按鈕名稱：詳情鈕用可見文字，放大鈕的圖片區不重複朗讀',()=>{
 const js=src('backgrounds.mjs');
 assert.doesNotMatch(js,/查看 \{name\} 背景與寶可夢/,'詳情鈕不再覆寫名稱');
 assert.match(js,/zoom\.setAttribute\('aria-label',trf\('放大 \{name\} 背景圖'/);
 assert.match(js,/visual\.append\(picture\(r\),type,node\('span','⤢','zoomhint'\)\);visual\.setAttribute\('aria-hidden','true'\)/);
});
test('V3 P1-4 鍵盤：焦點不被購物車固定列蓋住，表單元件有焦點框',()=>{
 const css=src('storefront.css');
 assert.match(css,/html:has\(body\.shop-page\)\{scroll-padding-bottom:110px\}/);
 assert.match(css,/\.shop-page :is\(input,select,textarea,summary\):focus-visible\{outline:3px solid #1d4ed8/);
 assert.match(css,/#detailDialog\{scroll-padding-bottom:160px\}/);
});
