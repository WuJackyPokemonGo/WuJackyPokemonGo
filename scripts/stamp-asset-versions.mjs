// Content-hash cache busting for the atlas bundle and shared stylesheets (the storefront bundle is
// stamped by stamp-storefront-version.mjs). When a file changes, every page that loads it gets a new
// ?v=, so phones and in-app browsers never keep stale JS/CSS after a deploy. CI checks they stay in sync.
import {readFileSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';
export const VERSIONED_ASSETS={
 'assets/backgrounds.bundle.js':['backgrounds.html','map.html'],
 'assets/landing.bundle.js':['index.html'],
 // 後台（12/07）：原本固定 ?v=20261116-override-fields，部署後手機可能拿到舊版；改成內容雜湊。
 'assets/cloud-admin.bundle.js':['cloud-admin.html','admin.html'],
 // 客人端結帳頁、會員頁（12/07）：原本直接載入 checkout.mjs／account.mjs，靠 10 分鐘快取過期；改成打包檔＋內容雜湊。
 'assets/checkout.bundle.js':['checkout.html','checkout-review.html'],
 'assets/account.bundle.js':['account.html'],
 // 公開購買須知（12/14）
 'assets/guide.bundle.js':['guide.html'],
 'guide.css':['guide.html'],
 'checkout.css':['checkout.html','checkout-review.html','account.html'],
 // 日文、韓文商品名稱對照表，切到這兩種語言才載入
 'assets/product-names.bundle.js':['index.html','backgrounds.html','map.html'],
 'site-refresh.css':['index.html','shop.html','backgrounds.html','map.html'],
 'storefront.css':['index.html','shop.html'],
 // 首頁和商品目錄的展示效果（12/22）
 'showcase.css':['index.html','shop.html'],
 'site-theme.css':['shop.html','backgrounds.html','map.html'],
 'shop-regions.css':['shop.html'],
 'backgrounds.css':['backgrounds.html','map.html'],
};
const root=new URL('../',import.meta.url);
export const assetVersion=asset=>'h'+createHash('sha256').update(readFileSync(new URL(asset,root))).digest('hex').slice(0,10);
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function expectedPages(){const pages=new Map();for(const [asset,files] of Object.entries(VERSIONED_ASSETS)){const v=assetVersion(asset);for(const f of files){const html=pages.get(f)??readFileSync(new URL(f,root),'utf8');const re=new RegExp('(["\'/])'+escape(asset)+'\\?v=[^"\']+','g');if(!re.test(html))throw Error(`${f} does not load ${asset}?v=`);pages.set(f,html.replace(new RegExp('(["\'/])'+escape(asset)+'\\?v=[^"\']+','g'),`$1${asset}?v=${v}`))}}return pages}
if(import.meta.url===`file://${process.argv[1]}`){for(const [f,html] of expectedPages()){const file=new URL(f,root);if(readFileSync(file,'utf8')!==html)writeFileSync(file,html)}console.log('asset versions stamped')}
