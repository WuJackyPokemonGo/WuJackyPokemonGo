import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {accountNote,ACCOUNT_NOTES} from '../checkout-service.mjs';
const snap=JSON.parse(readFileSync(new URL('./fixtures/catalog-snapshot.json',import.meta.url),'utf8')).products;

test('B-UNIT-GUARANTEE: the account line in the product description is carried as-is, with English',()=>{
 assert.deepEqual(accountNote({description:'套組含…\n\n📦 每隻寶可夢各 1 個帳號'}),['📦 每隻寶可夢各 1 個帳號','📦 One account per Pokémon']);
 assert.deepEqual(accountNote({description:'📦 所有寶可夢均在同一個帳號內（共 1 個帳號）'})[1],'📦 All Pokémon are in one account (1 account in total)');
 assert.equal(accountNote({description:'普通說明'}),null);assert.equal(accountNote(null),null);
 assert.deepEqual(accountNote({description:'📦 新的說法'}),['📦 新的說法','📦 新的說法'],'unknown wording is still shown, never dropped');
 // 快照裡出現過的 📦 說法都有英文
 for(const p of snap)for(const line of String(p.description||'').split('\n').map(s=>s.trim()).filter(s=>s.startsWith('📦')))assert.ok(ACCOUNT_NOTES[line],p.sku+' '+line);
});
test('B-UNIT-GUARANTEE: final confirmation always lists every line with SKU, price × qty, subtotal and the account note',()=>{
 const js=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8'),fn=js.slice(js.indexOf('function confirmSummary('),js.indexOf('function confirmEmail('));
 assert.match(fn,/det\.open=true;/);
 assert.match(fn,/訂單明細（\$\{lines\.length\} 款・共 \$\{units\} 件）/);
 assert.match(fn,/\(p\.sku\?p\.sku\+' · ':''\)\+money\(p\.price\)\+' × '\+qty/);
 assert.match(fn,/money\(p\.price\*qty\),'confirm-price'/);
 assert.match(fn,/const note=accountNote\(p\);if\(note\)info\.append/);
 assert.match(js,/購物車還有 \{n\} 項需要先處理/,'rows are 項, units are 件');
});
