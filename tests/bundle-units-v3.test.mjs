import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {isBundle,bundleCount} from '../bundle-info.mjs';
import {accountNote,p8591Amounts,p8591AmountLines} from '../checkout-service.mjs';
import {stockLabel} from '../storefront-service.mjs';
const snap=JSON.parse(fs.readFileSync(new URL('./fixtures/catalog-snapshot.json',import.meta.url)));const items=Array.isArray(snap)?snap:snap.products;
const bySku=s=>items.find(p=>p.sku===s);
test('V3 P1-3 套組庫存以「套」計：WJ-0052、WJ-0384 不再顯示「剩 1 帳」',()=>{
 for(const sku of ['WJ-0052','WJ-0384']){const now=bySku(sku);if(!now)continue;/* 單位文字用固定庫存驗，不受實際售完或補貨影響 */const p={...now,status:'available',stock_quantity:1,is_low_stock:true};assert.ok(isBundle(p),sku);assert.equal(stockLabel(p).text,'剩餘 1 套');assert.equal(stockLabel(p,'en').text,'1 set(s) left');assert.doesNotMatch(stockLabel(p).text,/帳/)}
 const single={name:'皮卡丘-倫敦背景',name_en:'Pikachu - London',status:'available',stock_quantity:1,is_low_stock:true};
 assert.equal(isBundle(single),false);assert.equal(stockLabel(single).text,'剩餘 1 帳');
 assert.equal(stockLabel({...single,stock_quantity:9,is_low_stock:false}).text,'庫存：9 帳');
});
test('V3 P1-3 交付說明只用資料寫明的數字：每套交付 N 個帳號／同一帳號內含 N 隻',()=>{
 const one='📦 每隻寶可夢各 1 個帳號',same='📦 所有寶可夢均在同一個帳號內（共 1 個帳號）';
 assert.deepEqual(accountNote({name:'冠軍色背八種各一',description:'x\n\n'+one}),['📦 每套交付 8 個帳號（每隻寶可夢各 1 個帳號）','📦 Each set delivers 8 accounts (one per Pokémon)']);
 assert.equal(accountNote({name:'皮卡丘-維羅博士助手（三隊長背景・3款套組）',description:one})[0],'📦 每套交付 3 個帳號（每隻寶可夢各 1 個帳號）');
 assert.equal(accountNote({name:'2026東京GO蓋章活動（3款背景・7隻）',description:one})[0],'📦 每套交付 7 個帳號（每隻寶可夢各 1 個帳號）','隻數優先於款數');
 assert.equal(accountNote({name:'組合包2',name_en:'Bundle 2',description:'・A × 2\n・B × 1\n・C × 1\n\n'+same})[0],'📦 每套 1 個帳號，同一帳號內含 4 隻寶可夢');
 // 資料不足：有套組字樣但沒有數量 → 沿用原本那一行，不推算
 assert.equal(accountNote({name:'某某套組',description:one})[0],one);
 assert.equal(bundleCount({name:'某某套組'}),null);
 // 年份不是數量；單隻商品照舊
 assert.equal(bundleCount({name:'曠野地帶2026全球'}),null);
 assert.equal(accountNote({name:'皮卡丘-倫敦背景',description:one})[0],one);
});
test('V3 P1-3 目錄裡的套組全部有數量或沿用原說明，單隻商品不會被當成套組',()=>{
 let sets=0;for(const p of items){if(!isBundle(p))continue;sets++;const s=stockLabel(p).text;assert.doesNotMatch(s,/帳/,p.sku+' '+s)}
 assert.ok(sets>=10,'目錄應有 10 件以上套組，實際 '+sets);
 for(const p of items)if(!isBundle(p))assert.doesNotMatch(p.name,/套組|組合包|各一/,p.sku);
});
test('V3 P1-3 卡片、詳情、購物車、結帳同一來源：stockLabel／accountNote',()=>{
 const sf=fs.readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8'),co=fs.readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(sf,/function stock\(p\)\{const label=stockLabel\(p,getLocale\(\)\)/);
 assert.match(sf,/isBundle\(p\)\?trf\('🟠 庫存只剩 \{n\} 套/);
 assert.match(sf,/const note=accountNote\(p\)/);assert.match(co,/const note=accountNote\(p\)/);
 const tr=fs.readFileSync(new URL('../storefront-translations.mjs',import.meta.url),'utf8');
 for(const k of ['剩餘 {n} 套','庫存：{n} 套','🟠 庫存只剩 {n} 套，你選了 {m}'])assert.ok(tr.includes(k),k);
});
test('V3 P1-3 8591 下單前預覽：商品金額、手續費、實際應付總額三行，與下單後同一算式',()=>{
 const a=p8591Amounts(230,6,6);assert.deepEqual([a.subtotal,a.fee,a.payable],[230,14,244]);
 const [zh,en]=p8591AmountLines(a);assert.deepEqual(zh,['商品小計：NT$ 230','8591 手續費（6%，最低 NT$ 6，由買家負擔）：NT$ 14','8591 應付金額：NT$ 244']);assert.equal(en.length,3);
 const co=fs.readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(co,/function renderP8591Preview\(\)\{const box=\$\('p8591Amounts'\);const a=is8591Choice\(method\)&&!current&&cartReady\(\)\?p8591Amounts\(cartSubtotal\(\)/);
 assert.match(co,/box\.replaceChildren\(\.\.\.\(a\?amountLines\(a\):\[\]\)\)/);
});
