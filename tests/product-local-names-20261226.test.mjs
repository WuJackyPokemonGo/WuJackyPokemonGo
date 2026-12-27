// 日文、韓文商品名稱：只改顯示、有官方名才換、英文原名保留、搜尋找得到。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {localProductName as local,localPokemonHint as hint,localProductNames} from '../product-local-names.mjs';
import {displayName,originalName,nameNote,loadLocalNames} from '../product-display-name.mjs';
import {inquiryText,searchMatch} from '../storefront-service.mjs';import {productName} from '../storefront-locale.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),products=JSON.parse(read('tests/fixtures/catalog-snapshot.json')).products,bySku=sku=>products.find(p=>p.sku===sku);
test('官方名對照：寶可夢、極巨化、色違、活動、球種、性別尺寸、樣子、套組',()=>{
 for(const [en,ja,ko] of [
  ['Dynamax Machop (Male, XXS) - Dark Skies','ダイマックスワンリキー（オス・XXS） - 紫黒の空','다이맥스 알통몬 (수컷, XXS) - 자흑의 하늘'],
  ['Shiny Dynamax Dialga XXS - GO Wild Area 2026 Background','色違いのダイマックスディアルガ（XXS） - GO ワイルドエリア2026 背景','색이 다른 다이맥스 디아루가 (XXS) - GO 와일드 에리어 2026 배경'],
  ['Kyurem, Zekrom & Reshiram - GO Wild Area 2026 Global (3 Master Ball Set)','キュレム・ゼクロム・レシラム - GO ワイルドエリア2026：グローバル（マスターボール 3匹セット）','큐레무, 제크로무, 레시라무 - GO 와일드 에리어 2026: 글로벌 (마스터볼 3마리 세트)'],
  ['Toxtricity (Low Key Form) - Pokémon Night Out London 2026','ストリンダー（ローなすがた） - Pokémon Night Out London 2026','스트린더 (로우한 모습) - Pokémon Night Out London 2026'],
  ['Pikachu - Hokkaido Pokelids','ピカチュウ - ポケふた 北海道','피카츄 - Hokkaido Pokelids'],
  ["Professor Willow's Assistant Pikachu",'ウィロー博士の助手ピカチュウ','윌로우박사의 조수 피카츄'],
 ]){assert.equal(local(en,'ja'),ja);assert.equal(local(en,'ko'),ko)}
});
test('查不到官方名就留英文：裝扮放括號、整段活動名不拆開翻，完全對不到時維持原樣',()=>{
 assert.equal(local("Batik Shirt Pikachu - Pikachu's Indonesia Journey 2026",'ja'),"ピカチュウ（Batik Shirt） - Pikachu's Indonesia Journey 2026");
 assert.equal(local('Bundle 2','ja'),'');assert.equal(displayName({name:'組合包2',name_en:'Bundle 2'},'ja'),'Bundle 2');
 for(const v of ['',null,undefined])assert.equal(local(v,'ja'),'');for(const l of ['zh','en','vi','th','id','es','pt'])assert.equal(local('Pikachu - Dark Skies',l),'');
});
test('換一半會讀不通的，整個名稱維持英文，小字放當地寶可夢名；專有的活動名可以留英文',()=>{
 for(const [en,l,h] of [['Latias - Champion Background (Master Ball)','ko','라티아스'],['Pikachu - World Championships 2024 (Snorkel Costume)','ja','ピカチュウ'],['Pikachu Pop Star costume','ja','ピカチュウ'],['Kalos Starters - Mega Background (3 Pokémon Set)','ja',''],['Champion Background Set - Six Species (Master Balls)','ja','']]){assert.equal(local(en,l),'',en);assert.equal(hint(en,l),h,en)}
 assert.equal(hint('Pikachu - Dark Skies','ja'),'','換好的不用再放一次');
 for(const p of products)for(const l of ['ja','ko']){const v=local(p.name_en,l);if(v){assert.doesNotMatch(v,/\b(Backgrounds?|Sets?|Costumes?|Species|Forms?|with|Male|Female|Shiny|Master Balls?)\b/i,p.sku+v);assert.match(v.split(' - ')[0],/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/,p.sku+v)}}
});
test('全部商品：名字裡有寶可夢的都換了，括號成對、沒有重複空格，尺寸、年份和等級都沒掉',()=>{
 for(const p of products)for(const l of ['ja','ko']){const v=local(p.name_en,l);if(!v){assert.match(p.name_en,/^Bundle |Background|Costume|Set\)|Form\)/i,p.sku);continue}
  assert.doesNotMatch(v,/ {2}|\(\(|（\(|undefined|null|\$/,p.sku+v);assert.equal((v.match(/[（(]/g)??[]).length,(v.match(/[）)]/g)??[]).length,p.sku);
  for(const m of p.name_en.match(/\b(XX[SL]|XS|20\d\d|\d+)\b/g)??[])assert.ok(v.includes(m),`${p.sku} ${l} 少了 ${m}：${v}`)}
});
test('首頁、圖鑑：切到日文或韓文才載入對照表；失敗維持英文，之後可以再試',async()=>{
 const p=bySku('WJ-0004');let calls=0;const ok=async()=>{calls++;return {localProductName:local,localPokemonHint:hint}};
 for(const l of ['zh','en','th'])assert.equal(await loadLocalNames(l,ok),false);assert.equal(calls,0);assert.equal(displayName(p,'ja'),p.name_en);assert.equal(originalName(p,'ja'),'');
 assert.equal(await loadLocalNames('ja',async()=>{throw Error('offline')}),false);assert.equal(displayName(p,'ja'),p.name_en);
 assert.equal(await loadLocalNames('ja',ok),true);assert.equal(await loadLocalNames('ko',ok),false);assert.equal(calls,1);
 assert.equal(displayName(p,'ja'),'フシギダネ - ANA ポケモンジェット 背景');assert.equal(originalName(p,'ja'),p.name_en);assert.deepEqual(nameNote(p,'ja'),[p.name_en,'en']);
 const c=products.find(x=>x.name_en==='Latias - Champion Background');assert.equal(displayName(c,'ja'),c.name_en);assert.deepEqual(nameNote(c,'ja'),['ラティアス','ja']);assert.deepEqual(nameNote(c,'en'),['','en']);
 assert.equal(displayName(p,'zh'),p.name);for(const l of ['en','vi','th','id','es','pt']){assert.equal(displayName(p,l),p.name_en);assert.equal(originalName(p,l),'')}
 for(const f of ['index.html','backgrounds.html','map.html'])assert.match(read(f),/<meta name="product-names" content="assets\/product-names\.bundle\.js\?v=h[0-9a-f]{10}">/,f);
 for(const f of ['landing','backgrounds','checkout'])assert.ok(!read(`assets/${f}.bundle.js`).includes('Into the Wild $Y'),f+' 不該內含對照表');
});
test('傳給 LINE 的購物清單、分享文字不變：仍是英文名加中文名',()=>{
 const p=products.find(x=>x.name_en==='Dynamax Bulbasaur - Dark Skies');for(const l of ['ja','ko']){assert.ok(local(p.name_en,l));assert.equal(productName(p,l),p.name_en);const t=inquiryText([p],[{id:p.id,qty:1}],'',l);assert.ok(t.includes(p.name_en+'（'+p.name+'）'));assert.ok(!t.includes(local(p.name_en,l)))}
 assert.match(read('storefront.mjs'),/const text=productName\(product,locale\)\+'\\n'\+url/);
});
test('搜尋：中、英、日、韓都找得到同一件；活動官方名也可以搜',()=>{
 const p=products.find(x=>x.name_en==='Dynamax Bulbasaur - Dark Skies'),other=bySku('WJ-0074');
 for(const q of ['妙蛙種子','Bulbasaur','フシギダネ','이상해씨','紫黒の空','자흑의 하늘','フシギダネ 紫黒の空','이상해씨 자흑의 하늘']){assert.ok(searchMatch(p,q),q);assert.ok(!searchMatch(other,q),q)}
 // 英文全名搜得到的商品，日文、韓文全名也要搜得到。
 for(const x of products)if(searchMatch(x,x.name_en))for(const n of localProductNames(x))assert.ok(searchMatch(x,n),x.sku+' '+n);
});
test('日文「ラティオス」是拉帝歐斯，不會把名字裡的オス當成公；單獨寫オス、メス仍是性別',()=>{
 const latios=bySku('WJ-0370'),latias=products.find(p=>/^Latias - Champion/.test(p.name_en)),male=products.find(p=>p.name_en==='Dynamax Eevee (Male) - Dark Skies'),female=products.find(p=>p.name_en==='Dynamax Eevee (Female) - Dark Skies');
 assert.ok(searchMatch(latios,'ラティオス'));assert.ok(!searchMatch(latias,'ラティオス'));
 for(const q of ['イーブイ オス','イーブイ（オス）']){assert.ok(searchMatch(male,q),q);assert.ok(!searchMatch(female,q),q)}assert.ok(searchMatch(female,'イーブイ メス'));assert.ok(!searchMatch(male,'イーブイ メス'));
});
test('裝扮官方寫法連寶可夢一起對；款式不確定的維持英文',()=>{
 for(const [sku,ja,ko] of [['WJ-0056','ピカチュウ - ハロウィン ハットとケープ','피카츄 - 핼러윈 해트와 케이프'],['WJ-0377','ピカチュウ - ハロウィン ハットとケープ（XXS・メス）','피카츄 - 핼러윈 해트와 케이프 (XXS, 암컷)'],['WJ-0057','ズバット - ハロウィン トップハット','주뱃 - 핼러윈 톱 해트'],['WJ-0054','ヤバチャ - リボン（がんさくフォルム）',''],['WJ-0055','ヤバチャ - リボン（しんさくフォルム）',''],['WJ-0058','ポッチャマ - ハロウィンいたずら飾り','팽도리 - 핼러윈 기념 모자'],['WJ-0059','フワライド - ハロウィンいたずら飾り','둥실라이드 - 핼러윈 기념 모자'],['WJ-0061','モクロー - ハロウィン衣装','나몰빼미 - 핼러윈 의상'],['WJ-0062','ケロマツ - ハロウィン 魔女の帽子','개구마르 - 핼러윈 마녀모자'],['WJ-0060','','']]){const en=bySku(sku).name_en;assert.equal(local(en,'ja'),ja,sku);assert.equal(local(en,'ko'),ko,sku)}
 const hanbok=bySku('WJ-0008').name_en;assert.equal(local(hanbok,'ko'),'피카츄 - 주황색 한복');assert.equal(local(hanbok,'ja'),'ピカチュウ - Orange Hanbok Korea');
 assert.match(local(bySku('WJ-0037').name_en,'ja'),/Moonlight/);assert.match(read('landing.mjs'),/nameNote\(p\);if\(note&&noteLang!=='en'\)/);
});
