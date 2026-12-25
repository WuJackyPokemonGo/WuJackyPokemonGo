// 後台客人備註：不能漏看，也不能當成 HTML。畫面實際操作另見 scripts/admin-notes-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {fakeDocument} from './fake-dom.mjs';
import {notePreview,noteForConfirm,noteBox,noteLine,createNotes,fillNotes} from '../order-note.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const withDoc=async f=>{const had=Object.getOwnPropertyDescriptor(globalThis,'document');globalThis.document=fakeDocument();try{return await f(globalThis.document)}finally{if(had)Object.defineProperty(globalThis,'document',had);else delete globalThis.document}};
const client=(rows,log,fail)=>({from:t=>({select:c=>({in:async(k,ids)=>{log.push([t,c,ids]);return fail?.on?{error:Error('x')}:{data:rows.filter(r=>ids.includes(r.id))}}})})});
test('清單摘要：約 30 字、換行併成一行、表情不切半、空白等於沒有',()=>{
 assert.equal(notePreview('第一行\r\n\n第二行'),'第一行 第二行');assert.equal(notePreview('字'.repeat(30)),'字'.repeat(30));assert.equal(notePreview('字'.repeat(31)),'字'.repeat(30)+'…');
 assert.equal(notePreview('👨‍👩‍👧'.repeat(31)),'👨‍👩‍👧'.repeat(30)+'…');for(const v of [null,undefined,'',' \n '])assert.equal(notePreview(v),'');
});
test('確認視窗：有備註才附上；太長會寫明全文在哪裡',()=>{
 assert.equal(noteForConfirm('  '),'');assert.equal(noteForConfirm('晚上再聯絡\n謝謝'),'\n\n📝 客人備註：\n晚上再聯絡\n謝謝');
 const long=noteForConfirm('字'.repeat(2000));assert.ok(long.length<400);assert.match(long,/全文在訂單上方/);
});
test('備註區塊：完整文字、純文字顯示；沒有就不產生元素',()=>withDoc(()=>{
 const html='<img src=x onerror=alert(1)>\n'+'長'.repeat(1900),box=noteBox(html);assert.equal(box.querySelector('.note-text').textContent,html);assert.equal(box.querySelector('.note-title').textContent,'📝 客人備註');assert.equal(box.querySelectorAll('img').length,0);
 assert.equal(noteBox(' \n'),null);assert.equal(noteLine(null),null);assert.doesNotMatch(read('order-note.mjs').replace(/\/\/.*/g,''),/innerHTML|insertAdjacentHTML/);
}));
test('清單補備註：每張單只讀一次、分批；登出後回來的結果不用；失敗要說而且下次會再試',()=>withDoc(async doc=>{
 const log=[],fail={on:false},notes=createNotes(client([{id:'a',customer_note:'要台灣背景'},{id:'b',customer_note:''}],log,fail),2);
 const mk=()=>['a','b','c'].map(id=>[id,doc.createElement('div')]),rows=mk();await fillNotes(notes,rows);
 assert.deepEqual(rows.map(r=>r[1].textContent),['📝 備註：要台灣背景','','']);assert.deepEqual(log,[['orders','id,customer_note',['a','b']],['orders','id,customer_note',['c']]]);
 const again=mk();await fillNotes(notes,again);assert.equal(log.length,2);assert.equal(again[0][1].textContent,'📝 備註：要台灣背景');
 const late=notes.load(['d']);notes.clear();assert.equal(await late,null);
 fail.on=true;const warn=[];await fillNotes(notes,mk(),m=>warn.push(m.textContent));assert.match(warn[0],/備註讀取失敗/);fail.on=false;const ok=mk();await fillNotes(notes,ok);assert.equal(ok[0][1].textContent,'📝 備註：要台灣背景');
}));
test('後台接線：詳情在下一步之後、金額之前；清單和兩個確認視窗都有；樣式是黃色不是紅色',()=>{
 const ui=read('checkout-admin-ui.mjs'),ops=read('operations-ui.mjs');
 assert.match(ui,/'focus-next'\),\.\.\.\[noteBox\(order\.customer_note\)\]\.filter\(Boolean\)\);if\(deadline\).*focus\.append\(money,who/);
 assert.match(ui,/訂單變成「已完成」。`\+noteForConfirm\(order\.customer_note\)/);assert.match(ui,/payDialog\(s,order\.customer_note,/);assert.equal(ui.match(/fillNotes\(notes,/g).length,2);assert.match(ui,/alerts\.stop\(\);notes\.clear\(\)/);
 assert.match(ops,/noteLine\(o\.customer_note\)/);assert.match(ops,/kind==='complete_order'\)\{const note=noteBox\(record\.customer_note/);
 for(const f of ['admin.html','cloud-admin.html'])assert.match(read(f),/\.customer-note\{[^}]*border-left:6px solid #e0a100;background:#fff3bf/);
});
