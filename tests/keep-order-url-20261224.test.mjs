// 會員下單後網址換成訂單，重新整理不會回到購物車。實際操作見 scripts/keep-order-check.cjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
const body=src.match(/function keepOrderURL\(id\)\{.*\}/)[0];
const run=({href,preview=false,profile={},id='ORDER-1'})=>{const calls=[];new Function('preview','profile','location','history','id',body+';keepOrderURL(id)')(preview,profile,{href},{state:{a:1},replaceState:(s,_,u)=>calls.push([s,String(u)])},id);return calls};
test('會員：只加訂單編號、拿掉 buy，語言保留，用 replaceState',()=>{
 assert.deepEqual(run({href:'https://x.test/checkout.html?buy=now&lang=ja'}),[[{a:1},'https://x.test/checkout.html?lang=ja&order=ORDER-1']]);
 assert.deepEqual(run({href:'https://x.test/checkout.html'}),[[{a:1},'https://x.test/checkout.html?order=ORDER-1']]);
 assert.doesNotMatch(src,/pushState/);
});
test('訪客、預覽、沒有訂單編號：網址不變',()=>{
 for(const o of [{profile:null},{preview:true},{id:null}])assert.deepEqual(run({href:'https://x.test/checkout.html',...o}),[]);
 assert.doesNotMatch(body,/code|secret/,'查詢碼不可以進網址');
});
test('下單成功才換網址，而且在顯示訂單之前',()=>{
 assert.equal(src.split('keepOrderURL(').length-1,2,'一個定義、一個呼叫');
 assert.match(src,/await service\.create\(payload,captchaToken\);.*keepOrderURL\(result\.id\);justDone='placed';renderOrder\(result\)/);
});
test('重試原訂單不受付款方式和購物車影響',()=>{
 assert.match(src,/\(!service\?\.pending&&\(!cartReady\(\)\|\|!taiwan\)\)/);
});
test('登入過期在讀設定之前處理，不會讓整頁載入失敗',()=>{
 const at=src.indexOf('try{await members.token()}catch'),load=src.indexOf("Promise.all([service.call('config')");
 assert.ok(at>0&&at<load);
});
