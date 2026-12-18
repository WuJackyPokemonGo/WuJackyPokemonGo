// 條款欄位字數提示（#187 邊界檢查後補）：到上限要明白提醒「超過的部分不會存入」，避免貼上時被瀏覽器靜默截斷沒發現。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {textLimitNote} from '../checkout-service.mjs';

test('字數提示：一般、接近上限（95%）、到上限',()=>{
 assert.deepEqual(textLimitNote(0,12000),{text:'0／12,000 字',level:''});
 assert.deepEqual(textLimitNote(11399,12000),{text:'11,399／12,000 字',level:''});
 assert.deepEqual(textLimitNote(11400,12000),{text:'11,400／12,000 字：接近上限（剩 600 字）',level:'warn'});
 assert.deepEqual(textLimitNote(11774,12000),{text:'11,774／12,000 字：接近上限（剩 226 字）',level:'warn'},'第九階段英文條款修訂稿約 11,774 字');
 assert.equal(textLimitNote(12000,12000).level,'error');assert.match(textLimitNote(12000,12000).text,/超過的部分不會存入/);
 assert.deepEqual(textLimitNote(5,0),{text:'',level:''});assert.deepEqual(textLimitNote(-3,10),{text:'0／10 字',level:''});
});

test('字數單位和 textarea maxLength 一致（UTF-16），emoji 算 2；後台因此比資料庫嚴格',()=>{
 const s='✨🐱';assert.equal(s.length,3);assert.equal([...s].length,2);
 assert.equal(textLimitNote(s.length,3).level,'error','用 value.length（和 maxLength 同單位）判斷到上限');
});

test('後台條款欄位接上字數提示（兩個後台頁面樣式相同）',async()=>{
 const ui=await readFile(new URL('../checkout-admin-ui.mjs',import.meta.url),'utf8');
 assert.match(ui,/const area=[^\n]*textLimitNote\(t\.value\.length,max\)[^\n]*t\.addEventListener\('input',upd\)/);
 const a=await readFile(new URL('../admin.html',import.meta.url),'utf8'),c=await readFile(new URL('../cloud-admin.html',import.meta.url),'utf8');
 assert.equal(a,c);assert.match(a,/\.char-count\[data-level=error\]/);
});
