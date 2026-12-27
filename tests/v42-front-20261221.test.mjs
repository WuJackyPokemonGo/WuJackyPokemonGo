// 第十階段 V4.2 前台補修（12/21）：結帳 CLS、圖鑑代用封面放大鈕名稱、英文詳情 6 件。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const CJK=/[\u4e00-\u9fff]/;
const html=src('checkout.html');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
function runEarly({search='',saved=null,languages=[],language='zh-TW',session=null,cart=[],preview=false}={}){
 const els={};const el=id=>els[id]??=({id,hidden:true,textContent:'',classList:{set:new Set(),add(...c){c.forEach(x=>this.set.add(x))},contains(c){return this.set.has(c)}},setAttribute(){},appendChild(c){(this.children??=[]).push(c)}});
 const store={wj_store_locale:saved,wj_member_session_v1:session&&JSON.stringify(session),wj_live_inquiry_cart_v1:JSON.stringify(cart)};
 const ctx={window:{},location:{search},navigator:{languages,language},localStorage:{getItem:k=>store[k]??null},URLSearchParams,Number,Array,JSON,
  document:{body:{getAttribute:a=>a==='data-preview'&&preview?'true':null},documentElement:{lang:'zh-Hant'},querySelectorAll:()=>[],getElementById:el,createElement:t=>({tag:t,className:'',textContent:'',appendChild(c){(this.children??=[]).push(c)}})}};
 vm.createContext(ctx);for(const s of scripts)vm.runInContext(s,ctx);return {W:ctx.window.__wjEarly,els,doc:ctx.document};
}
test('V4.2 P1-01 結帳：提前排版的語言判斷與 storefront-locale 一致（語言清單相同）',async()=>{
 const {supportedLocales,resolveLocale}=await import('../storefront-locale.mjs');
 const list=/var S=(\[[^\]]+\])/.exec(scripts[0])[1];assert.deepEqual(JSON.parse(list.replace(/'/g,'"')),supportedLocales);
 const cases=[{languages:['zh-TW']},{languages:['fr','ja']},{languages:['fr'],language:'fr'},{saved:'en',languages:['zh-TW']},{search:'?lang=zh',saved:'en'},{languages:['in-ID']},{languages:[],language:'de'}];
 for(const c of cases){const want=resolveLocale(c.saved??null,c.languages??[],c.language??'zh-Hant',new URLSearchParams(c.search??'').get('lang'))==='zh';
  assert.equal(runEarly(c).W.zh,want,JSON.stringify(c))}
});
test('V4.2 P1-01 結帳：沒有登入紀錄 → 第一次畫面就是「需先登入」卡、訪客版聯絡卡、購物車列數；有紀錄 → 會員列',()=>{
 let r=runEarly({cart:[{id:'a',qty:1},{id:'b',qty:2},{bad:1}]});
 assert.equal(r.els.signInNotice.hidden,false);assert.ok(r.els.contactCard.classList.contains('guest-view'));assert.ok(r.els.contactCard.classList.contains('booting'));
 assert.equal(r.els.lookupCard.hidden,true);assert.equal(r.els.items.children.length,2,'無效的購物車項目不算');assert.equal(r.els.items.children[0].children[2].className,'loading-qty');
 r=runEarly({session:{user:{email:'demo@example.com'}},languages:['en-US']});
 assert.equal(r.els.memberBar.hidden,false);assert.equal(r.els.memberName.textContent,'Signed in: demo@example.com');assert.equal(r.els.signInNotice?.hidden??true,true);assert.equal(r.doc.documentElement.lang,'en');
 r=runEarly({search:'?buy=now',cart:[]});assert.equal(r.els.items.children.length,1);
 r=runEarly({preview:true});assert.equal(r.W,undefined,'流程預覽頁不做提前排版');
});
test('V4.2 P1-01 結帳：提前排版緊接在各區塊後面；訪客可結帳／載入失敗在同一張卡換文字，不收起版面',()=>{
 const order=['<div class="layout">','<div id="items"></div><script>','<section class="card" id="contactCard"><script>','<section class="card lookup" id="lookupCard"><script>','<script type="module" src="assets/checkout.bundle.js'];
 let at=-1;for(const n of order){const i=html.indexOf(n);assert.ok(i>at,n);at=i}
 assert.ok(html.indexOf('__wjEarly={')<html.indexOf('<div class="layout">'));
 assert.equal(src('checkout-review.html'),html.replace('<title>Wu Jacky｜自助結帳</title>','<title>Wu Jacky｜自助結帳流程預覽</title>').replace('<body>','<body data-preview="true">'));
 const js=src('checkout.mjs');
 assert.match(js,/guest:\[\['也可以不登入，直接以訪客身分結帳。','You can also check out as a guest without signing in\.'\]/);
 assert.match(js,/failed:\[CHECKOUT_ERRORS\.load_failed,\['重新整理','Reload'\],null\]/);
 assert.doesNotMatch(js,/closeCheckout\(config&&config\.enabled===false\?'closed':'load_failed'\)/,'載入失敗不再把版面整塊收起');
 assert.match(js,/loadFailed\?tr\('購物車暫時無法載入','Your cart could not be loaded'\)/);
 const css=src('checkout.css');
 assert.match(css,/\.item\.loading-row \.loading-qty\{display:block;height:44px;margin-top:10px\}/);
 assert.match(css,/#contactCard\.guest-view #guestPrompt\{display:block\}/);
});
test('V4.2 P1-03 圖鑑：放大鈕裡的代用封面不顯示「查看收藏詳情」，鈕裡看得到的字都在按鈕名稱裡',()=>{
 assert.match(src('site-refresh.css'),/body\.atlas-page \.cardzoom \.cover-hint\{display:none\}/);
 assert.match(src('backgrounds.mjs'),/node\('span',getLocale\(\)!=='zh'\?row\.series:row\.series_zh\|\|row\.series,'cover-series'\),' ',node\('span',regionLabel\(row\),'cover-region'\)/,'系列與地區之間有空白，axe 讀到的可見字才和名稱一致');
 assert.match(src('site-refresh.css'),/\.cover-mark:before\{content:'WJ';content:'WJ'\/''\}/,'WJ 標誌不給替代文字');
 assert.match(src('backgrounds.mjs'),/function coverZoomLabel\(row\)\{return trf\('放大 \{name\} 背景圖','Enlarge \{name\} background'/);
});
const items=JSON.parse(src('tests/fixtures/catalog-snapshot.json')).products,sku=s=>items.find(p=>p.sku===s);
test('V4.2 英文詳情：WJ-0009／0179／0153／0244／0245／0246 不再有中文；全目錄 0 件',async()=>{
 const {localizedDescription}=await import('../description-en.mjs');
 for(const s of ['WJ-0009','WJ-0179','WJ-0153','WJ-0244','WJ-0245','WJ-0246']){const p=sku(s);if(!p)continue;assert.doesNotMatch(localizedDescription(p,'en'),CJK,s)}
 assert.equal(items.filter(p=>CJK.test(localizedDescription(p,'en'))).length,0);
 const e9=localizedDescription(sku('WJ-0009'),'en');
 assert.match(e9,/Single region: NT\$ 100\nSet of 4: NT\$ 300/);assert.match(e9,/not included in this four-color set/);
 assert.match(e9,/📦 One account per Pokémon/,'WJ-0009 列了單區價，不推算一套幾個帳號');assert.doesNotMatch(e9,/delivers 4 accounts/);
 assert.match(localizedDescription(sku('WJ-0246'),'en'),/・Noibat \(costume, XXL\) × 1/);
 assert.match(localizedDescription(sku('WJ-0245'),'en'),/☄️ Rayquaza also comes with 1 Meteorite/);
 assert.match(localizedDescription(sku('WJ-0179'),'en'),/^1\. Manchester, United Kingdom$/m);
 const {accountNote}=await import('../checkout-service.mjs');
 assert.deepEqual(accountNote(sku('WJ-0009')),['📦 每隻寶可夢各 1 個帳號','📦 One account per Pokémon']);
 assert.match(accountNote(sku('WJ-0052'))[0],/每套交付 3 個帳號/,'其他套組照舊');
});
test('V4.2 P1-02 搜尋首屏：只在搜尋狀態改成名稱價格優先的橫式卡片；矮螢幕桌機收起語言說明與英文小標',()=>{
 const css=src('site-refresh.css');
 assert.match(css,/body\.shop-page\.catalog-searching #activeFilters\.keyword-only\{display:none\}/);
 assert.match(css,/@media\(max-width:1024px\)\{\n body\.shop-page\.catalog-searching #products\.grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
 assert.match(css,/body\.shop-page\.catalog-searching #products \.cardbody \.name\{order:1;min-height:0\}/);
 assert.match(css,/body\.shop-page\.catalog-searching #products \.cardbody \.card-purchase\{order:2;margin-top:0\}/);
 assert.match(css,/@media\(max-width:600px\)\{\n body\.shop-page\.catalog-searching #products\.grid\{grid-template-columns:1fr\}/);
 assert.match(css,/@media\(min-width:601px\) and \(max-height:650px\)\{\n body\.shop-page \.header-actions \.language-control>span\{display:none\}/);
 // 一般首頁、目錄（不在搜尋）不受影響：卡片規則都掛在 catalog-searching 底下
 const block=css.slice(css.indexOf('/* V4.2 P1-02'));for(const line of block.split('\n').filter(l=>/#products/.test(l)))assert.match(line,/catalog-searching/,line);
 assert.match(src('storefront.mjs'),/document\.body\.classList\.toggle\('catalog-searching', searching\)/);
});
