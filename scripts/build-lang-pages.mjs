// 語言短網址：wujacky.com/ja → 首頁日文（?lang=ja）。保留其他參數（例如 src 來源追蹤）。
import {mkdirSync,writeFileSync} from 'node:fs';
export const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
// 分享預覽（LINE／Threads／FB／Discord 貼 wujacky.com/en 等短網址時顯示的標題、說明、大圖），各語言自己的文字。
export const OG={
 zh:['zh-Hant','zh_TW','Wu Jacky Pokémon GO｜色違與限定背景收藏','瀏覽商品目錄、查背景圖鑑，或在世界地圖按城市探索限定背景。'],
 en:['en','en_US','Wu Jacky Pokémon GO | Shiny & Special Background Collection','Browse the collection, search the background atlas, or explore location backgrounds city by city on the world map.'],
 ja:['ja','ja_JP','Wu Jacky Pokémon GO｜色違い・限定背景コレクション','商品カタログ、背景図鑑、世界地図で都市ごとの限定背景を探せます。'],
 ko:['ko','ko_KR','Wu Jacky Pokémon GO | 색이 다른 포켓몬·한정 배경 컬렉션','상품 카탈로그와 배경 도감을 보고, 세계 지도에서 도시별 한정 배경을 찾아보세요.'],
 vi:['vi','vi_VN','Wu Jacky Pokémon GO | Bộ sưu tập Shiny & nền đặc biệt','Xem danh mục sản phẩm, tra cứu nền đặc biệt và khám phá nền theo từng thành phố trên bản đồ thế giới.'],
 th:['th','th_TH','Wu Jacky Pokémon GO | คอลเลกชันโปเกมอนสีแตกต่างและพื้นหลังพิเศษ','ดูแคตตาล็อกสินค้า ค้นหาพื้นหลังพิเศษ และสำรวจพื้นหลังตามเมืองบนแผนที่โลก'],
 id:['id','id_ID','Wu Jacky Pokémon GO | Koleksi Shiny & Latar Belakang Spesial','Lihat katalog, cari latar belakang spesial, dan jelajahi latar belakang lokasi per kota di peta dunia.'],
 es:['es','es_ES','Wu Jacky Pokémon GO | Colección de Pokémon variocolor y fondos especiales','Explora el catálogo, busca fondos especiales y descubre fondos de lugar ciudad por ciudad en el mapa mundial.'],
 pt:['pt','pt_BR','Wu Jacky Pokémon GO | Coleção de Pokémon brilhantes e fundos especiais','Veja o catálogo, pesquise fundos especiais e explore fundos de localidade por cidade no mapa-múndi.']};
const esc=s=>s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
const IMAGE='https://wujacky.com/assets/og/store.jpg?v=2026122702';
export function langPage(lang){
 if(!LANGS.includes(lang))throw Error('Unsupported language');
 const [html,locale,title,desc]=OG[lang],t=esc(title),d=esc(desc);
 const meta=`<meta name="description" content="${d}"><meta property="og:type" content="website"><meta property="og:site_name" content="Wu Jacky Pokémon GO"><meta property="og:locale" content="${locale}"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:url" content="https://wujacky.com/${lang}/"><meta property="og:image" content="${IMAGE}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}"><meta name="twitter:image" content="${IMAGE}">`;
 return `<!doctype html><html lang="${html}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>${t}</title>${meta}<link rel="canonical" href="https://wujacky.com/?lang=${lang}"><meta http-equiv="refresh" content="0;url=../?lang=${lang}"><script>const u=new URL('../',location.href);new URLSearchParams(location.search).forEach((v,k)=>{if(k!=='lang')u.searchParams.set(k,v)});u.searchParams.set('lang','${lang}');location.replace(u.href)</script></head><body><a href="../?lang=${lang}">${t}</a></body></html>\n`;
}
if(import.meta.url===`file://${process.argv[1]}`){
 for(const lang of LANGS){const dir=new URL(`../${lang}/`,import.meta.url);mkdirSync(dir,{recursive:true});writeFileSync(new URL('index.html',dir),langPage(lang))}
 console.log('language pages:',LANGS.length);
}
