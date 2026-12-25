// 商品目錄頁尾的「上架中商品清單」：不執行 JavaScript 也讀得到名稱、價格、分類與連結，真人可以展開使用。
// 部署打包（scripts/stage-pages.mjs）時才從 data/catalog-snapshot.json 產生，寫進 _site/shop.html；
// repo 裡的 shop.html 只有一個標記，不存清單，所以清單永遠和同一次部署的快照一致，也不用手動維護。
import {listedProducts,priceText,productHref,inGroups,PENDING,taipeiTime as inTaipei} from '../all-products.mjs';
import {t} from '../storefront-locale.mjs';
export {listedProducts,priceText,productHref};
export const MARKER='<!--ALL_PRODUCTS-->';
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const TEXT={
 'zh-Hant':['上架中商品清單','最後核對','台灣時間','實際價格與庫存以商品頁為準。','目前沒有上架商品。'],
 en:['Available products','Last checked','Taiwan time','Prices and stock on the product page are the ones that apply.','No products are listed right now.'],
 ja:['販売中の商品リスト','最終確認','台湾時間','実際の価格と在庫は商品ページをご確認ください。','現在、販売中の商品はありません。'],
 ko:['판매 중인 상품 목록','마지막 확인','대만 시간','실제 가격과 재고는 상품 페이지를 기준으로 합니다.','현재 판매 중인 상품이 없습니다.'],
 vi:['Danh sách sản phẩm đang bán','Kiểm tra lần cuối','giờ Đài Loan','Giá và tồn kho thực tế theo trang sản phẩm.','Hiện chưa có sản phẩm nào đang bán.'],
 th:['รายการสินค้าที่มีจำหน่าย','ตรวจสอบล่าสุด','เวลาไต้หวัน','ราคาและสต็อกจริงให้ยึดตามหน้าสินค้า','ขณะนี้ยังไม่มีสินค้าที่จำหน่าย'],
 id:['Daftar produk yang tersedia','Terakhir diperiksa','waktu Taiwan','Harga dan stok sebenarnya mengikuti halaman produk.','Saat ini belum ada produk yang tersedia.'],
 es:['Lista de productos disponibles','Última comprobación','hora de Taiwán','El precio y el stock válidos son los de la página del producto.','Ahora mismo no hay productos disponibles.'],
 pt:['Lista de produtos disponíveis','Última verificação','horário de Taiwan','O preço e o estoque válidos são os da página do produto.','No momento não há produtos disponíveis.']
};
// 樣式跟著清單一起產生：沒有清單時頁面不多任何東西。購物車列固定在底部時留出空間，標題才點得到。
const CSS='.all-products{margin-top:14px;font-size:13px}.all-products summary{min-height:44px;display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:700}.all-products summary::before{content:"▸"}.all-products[open]>summary::before,.all-products details[open]>summary::before{content:"▾"}.all-products summary::-webkit-details-marker{display:none}.all-products-groups details{border-top:1px solid #e5e7eb}.all-products-groups summary{font-size:14px}.all-products li em{font-style:normal;font-weight:700;color:#8a4b00}.all-products ul{list-style:none;margin:8px 0 0;padding:0}.all-products li{display:flex;flex-wrap:wrap;gap:2px 10px;padding:10px 0;border-top:1px solid #e5e7eb;overflow-wrap:anywhere}.all-products li a{white-space:normal;flex:1 1 100%}.all-products li i{font-style:normal}.all-products:not(.ready) li a{pointer-events:none;color:inherit;text-decoration:none}.all-products.ready .need-js,.all-products [hidden]{display:none}.all-products summary span[lang],.all-products p span[lang]{display:none}html[lang="zh-Hant"] .all-products :is(summary,p) span[lang="zh-Hant"],html[lang="en"] .all-products :is(summary,p) span[lang="en"],html[lang="ja"] .all-products :is(summary,p) span[lang="ja"],html[lang="ko"] .all-products :is(summary,p) span[lang="ko"],html[lang="vi"] .all-products :is(summary,p) span[lang="vi"],html[lang="th"] .all-products :is(summary,p) span[lang="th"],html[lang="id"] .all-products :is(summary,p) span[lang="id"],html[lang="es"] .all-products :is(summary,p) span[lang="es"],html[lang="pt"] .all-products :is(summary,p) span[lang="pt"]{display:inline}.shop-page:has(#cartbar:not([hidden])) .all-products{padding-bottom:calc(96px + env(safe-area-inset-bottom))}';
// 顯示最後核對時間；商品沒有異動時 generated_at 會停在上次異動，看起來像沒更新。沒有 checked_at 才退回 generated_at。
export const listTime=s=>typeof s.checked_at==='string'&&!Number.isNaN(Date.parse(s.checked_at))?s.checked_at:s.generated_at;
export function taipeiTime(iso){if(Number.isNaN(Date.parse(iso)))throw Error('catalog snapshot has no valid time');return inTaipei(iso)}
// 快照壞掉就丟錯、不部署；全部售完是正常情況，不算壞掉。
function checkSnapshot(s){
 if(!Array.isArray(s?.products)||!s.products.length)throw Error('all-products list would be empty: catalog snapshot has no products');
 const seen=new Set();
 for(const p of s.products){if(!p||typeof p.id!=='string'||!p.id||seen.has(p.id)||typeof p.name!=='string'||!p.name.trim()||typeof p.status!=='string'||!Array.isArray(p.tags)||!(p.price==null||typeof p.price==='number'))throw Error('catalog snapshot has a damaged product: '+(p?.sku??p?.id??'?'));seen.add(p.id)}
}
// 主程式接手前連結不能點（tabindex 和 CSS），開啟後由 all-products.mjs 重畫成一般連結。
const row=p=>`<li${priceText(p).startsWith('NT$')?'':' data-ask'}${p.status==='inquiry_only'?' data-pending':''}><a href="${esc(productHref(p))}" tabindex="-1">${esc(p.name)}</a>${p.name_en&&p.name_en!==p.name?`<span lang="en">${esc(p.name_en)}</span>`:''}<b>${priceText(p)}</b>${p.status==='inquiry_only'?`<em>${PENDING}</em>`:''}${p.tags.length?`<i>${p.tags.map(esc).join('、')}</i>`:''}</li>`;
const CODES={'zh-Hant':'zh'};
const group=g=>`<details data-group="${esc(g.key)}"><summary>${Object.keys(TEXT).map(lang=>`<span lang="${lang}">${esc(t(g.key,CODES[lang]??lang))} (${g.rows.length})</span>`).join('')}</summary><ul>\n${g.rows.map(row).join('\n')}\n</ul></details>`;
export function allProductsHtml(snapshot){
 checkSnapshot(snapshot);
 const rows=listedProducts(snapshot.products),at=taipeiTime(listTime(snapshot));
 const say=f=>Object.entries(TEXT).map(([lang,t])=>`<span lang="${lang}">${f(t)}</span>`).join('');
 return `<style>${CSS}</style><details id="allProducts" class="wrap all-products" data-checked="${esc(listTime(snapshot))}"><summary>${say(t=>`${t[0]} (${rows.length})`)}</summary><p class="all-products-time">${say(t=>`${t[1]}: ${at} (${t[2]}) · ${t[3]}`)}</p><p class="need-js">商品頁需要開啟 JavaScript；也可以在 LINE 搜尋 @WuJacky 詢問。 / Product pages need JavaScript. You can also find us on LINE: @WuJacky.</p><p class="all-products-none"${rows.length?' hidden':''}>${say(t=>t[4])}</p><div class="all-products-groups">\n${inGroups(rows).map(group).join('\n')}\n</div><!--/ALL_PRODUCTS--></details>`;
}
export function injectAllProducts(html,snapshot){
 if(html.split(MARKER).length!==2)throw Error('shop.html must contain exactly one '+MARKER);
 return html.replace(MARKER,()=>allProductsHtml(snapshot));
}
// 從成品頁面把清單讀回來，和快照逐件比對。回傳問題清單，空陣列＝一致。
export function checkAllProducts(html,snapshot){
 const problems=[],block=html.match(/<details id="allProducts"[^>]*data-checked="([^"]*)"[^>]*>([\s\S]*?)<!--\/ALL_PRODUCTS--><\/details>/);
 if(!block)return ['shop.html 沒有上架中商品清單'];
 if(block[1]!==listTime(snapshot))problems.push(`清單時間 ${block[1]} 與快照 ${listTime(snapshot)} 不同`);
 const got=new Map([...block[2].matchAll(/<li(?: data-ask)?(?: data-pending)?><a href="shop\.html\?product=([^"]+)" tabindex="-1">([^<]*)<\/a>[\s\S]*?<b>([^<]*)<\/b>/g)].map(m=>[decodeURIComponent(m[1]),m]));
 const want=listedProducts(snapshot.products);
 if((block[2].match(/<li[ >]/g)??[]).length!==want.length)problems.push(`清單件數與快照應列的 ${want.length} 件不同`);
 for(const p of want){const m=got.get(p.id);if(!m)problems.push(`清單缺少 ${p.sku??p.id}`);else if(m[2]!==esc(p.name)||m[3]!==priceText(p))problems.push(`${p.sku??p.id} 的名稱或價格與快照不同`);got.delete(p.id)}
 for(const id of got.keys())problems.push(`清單多出不該列的商品 ${id}`);
 return problems;
}
