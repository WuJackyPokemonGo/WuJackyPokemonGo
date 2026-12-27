import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PAY_ROUTES,payRoute,P8591_PLACED,overseasPlaced,OTHER_METHODS} from '../checkout-service.mjs';
import {openRoutes} from '../guide.mjs';
import {routeLines} from '../order-rules.mjs';

test('B-PAY-ROUTE: every method belongs to exactly one route',()=>{
 for(const m of ['bank','cardless','cardless2','linepay'])assert.equal(payRoute(m),'taiwan');
 for(const m of ['p8591','p8591_hk'])assert.equal(payRoute(m),'p8591');
 for(const [m] of OTHER_METHODS)assert.equal(payRoute(m),'overseas',m);
 assert.equal(payRoute('unknown'),null);
});
test('B-PAY-ROUTE: route texts repeat only rules already shown elsewhere on the site',()=>{
 const zh=k=>PAY_ROUTES[k].lines.map(l=>l[0]).join('');
 assert.match(routeLines('taiwan',{hold_minutes:60,report_grace_minutes:60}).map(l=>l[0]).join(''),/1 小時內付清（以實際入帳時間為準），2 小時內在訂單頁回報/);assert.doesNotMatch(zh('taiwan'),/\d+ ?(小時|分鐘)/,'設定讀到前不寫數字');
 assert.match(P8591_PLACED[0],/12 小時內於 8591 開立您的專屬賣場，開立後保留 24 小時/);assert.match(zh('p8591'),/12 小時內於 8591 開立你的專屬賣場/);assert.match(zh('p8591'),/保留 24 小時/);
 assert.match(overseasPlaced('payme')[0],/12 小時內透過 LINE 聯繫你.*保留 24 小時，逾時未付款會自動取消/);assert.match(zh('overseas'),/12 小時內透過官方 LINE 報價/);
 assert.match(zh('p8591')+zh('overseas'),/不需要在網站回報/);
 // 待決策的政策不寫進路線說明
 for(const k of Object.keys(PAY_ROUTES))assert.doesNotMatch(zh(k),/退款|重複付款|撥款|逾期入帳/,k);
 for(const r of Object.values(PAY_ROUTES)){assert.equal(r.title.length,2);for(const l of r.lines){assert.equal(l.length,2);assert.ok(l[1]&&!/[一-鿿]/.test(l[1]),l[1])}}
});
test('B-PAY-ROUTE: the guide lists only routes with an open method',()=>{
 assert.deepEqual(openRoutes({payment_methods:['bank','linepay']}),['taiwan']);
 assert.deepEqual(openRoutes({payment_methods:['p8591','payme','bank']}),['taiwan','p8591','overseas']);
 assert.deepEqual(openRoutes(null),[]);
});
test('B-PAY-ROUTE: final confirmation shows the route for the chosen method',()=>{
 const js=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8'),fn=js.slice(js.indexOf('function confirmSummary('),js.indexOf('function confirmEmail('));
 assert.match(fn,/const r=PAY_ROUTES\[payRoute\(payload\.payment_method\)\];if\(r\)row\('🧭 '\+tr\('付款流程','How to pay'\)/);
 const g=readFileSync(new URL('../guide.mjs',import.meta.url),'utf8');assert.match(g,/const routes=openRoutes\(config\);/);
});
