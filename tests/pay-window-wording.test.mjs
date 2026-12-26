// 付款與回報期限的說法一致：1 小時內付清、2 小時內回報；滿 2 小時仍未回報才自動取消。
// 防止「保留 1 小時就取消」之類的舊說法再出現。8591、海外的 24 小時規則不受影響。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {execFileSync} from 'node:child_process';
import {routeLines,ruleText} from '../order-rules.mjs';import {nextStep} from '../order-focus.mjs';
const root=new URL('../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8');
const ONE='(?:1|１|一|60)\\s*(?:個)?\\s*(?:小時|分鐘)',CANCEL='(?:取消|釋出|失效)';
const OLD=[
 new RegExp(`保留\\s*${ONE}`),                                          // 保留 1 小時
 new RegExp(`${ONE}(?:後|內未付款|內沒付款|未付款|沒付款)[^。；;|\\n]{0,24}${CANCEL}`), // 60 分鐘後…取消
 new RegExp(`${ONE}內付(?:款|清)[^。；;|\\n]{0,6}[，,]\\s*逾時[^。；;|\\n]{0,8}${CANCEL}`), // 1 小時內付款，逾時自動取消
 /(?:held|hold|reserved|kept)\s+(?:for\s+)?(?:1|one|an)\s+hour|(?:held|reserved|kept)\s+for\s+60\s+min/i,
 /(?:after|within)\s+(?:1|one|an)\s+hour(?:(?!2 hours|two hours)[^.;\n]){0,60}cancel/i,
];
export const oldWording=text=>OLD.map(re=>text.match(re)?.[0]).filter(Boolean);
test('檢查抓得到舊說法，不誤抓正確說法和 24 小時規則',()=>{
 for(const bad of ['未付款訂單保留 1 小時，逾時自動取消','訂單保留一小時','保留 60 分鐘','再下一張單不付款，60 分鐘後（最多再晚 5 分鐘）應該自動取消','台灣付款方式需於下單後 1 小時內付款，逾時自動取消','Unpaid orders are held for 1 hour and cancelled automatically after that','Pay within 1 hour or the order is cancelled','Orders are cancelled if unpaid; reserved for 60 minutes'])assert.ok(oldWording(bad).length,bad);
 for(const good of ['下單後 1 小時內付清（以實際入帳時間為準），2 小時內回報付款；滿 2 小時仍未回報，訂單會自動取消','開立後保留 24 小時，逾時自動取消','pay in full within 1 hour of ordering and report the payment within 2 hours. Orders not reported within 2 hours are cancelled automatically','The order is held for 24 hours after the quote; unpaid orders are cancelled automatically'])assert.deepEqual(oldWording(good),[],good);
});
test('網站、SQL 預設條款、通知程式、說明文件都沒有舊說法',()=>{
 const files=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8',maxBuffer:1<<26}).split('\0').filter(f=>/\.(html|mjs|cjs|js|ts|sql|md|txt)$/.test(f)&&!/^(tests|scripts|p|bg)\//.test(f)
  // 歷史紀錄保留原文：進度檔、12/14 買家檢視（當時就是在指出這個問題）
  &&!['PROGRESS.md','docs/buyer-review-20261214.md'].includes(f));
 assert.ok(files.includes('supabase/review/self-checkout.sql')&&files.includes('checkout.html')&&files.includes('guide.html')&&files.includes('supabase/functions/store-maintenance/worker.mjs'));
 for(const f of files)assert.deepEqual(oldWording(read(f)),[],f);
});
test('每個說明期限的地方都寫 1 小時內付清、2 小時內回報（中英文）；沒讀到設定就不寫數字',()=>{
 const sql=read('supabase/review/self-checkout.sql'),config={hold_minutes:60,report_grace_minutes:60},route=routeLines('taiwan',config);
 for(const [k,v] of Object.entries({條款:sql.match(/\n(4\. .*)\n5\. 已回報/)[1],付款流程:route.map(l=>l[0]).join(''),結帳摘要:ruleText('summary',config)[0],購買須知:ruleText('pay',config)[0]+ruleText('report',config)[0]})){assert.match(v,/1 小時內付清/,k);assert.match(v,/2 小時內在?[^。]{0,6}回報付款/,k)}
 const en=sql.match(/\n(4\. Bank.*)\n5\. Reported/)[1];for(const v of [en,ruleText('summary',config)[1],ruleText('pay',config)[1]+ruleText('cancel',config)[1]]){assert.match(v,/within 1 hour of ordering/);assert.match(v,/within 2 hours are cancelled automatically/)}
 for(const c of [config,null])for(const k of ['pay','report','cancel','summary','route'])for(const t of ruleText(k,c))assert.deepEqual(oldWording(t),[],k);
 for(const [f,keys] of [['checkout.html',['summary']],['checkout-review.html',['summary']],['guide.html',['pay','report','cancel']]])for(const k of keys)assert.ok(read(f).includes(`data-rule="${k}"`),f+' '+k);
});
test('自動取消後：轉帳、無卡、LINE Pay 說「沒收到回報」，不說「未付款」；8591、海外照舊',()=>{
 for(const m of ['bank','cardless','cardless2','linepay'])assert.match(nextStep({auto_cancelled:true,payment_method:m}),/期限內沒有付款回報/);
 for(const m of ['p8591','payme'])assert.match(nextStep({auto_cancelled:true,payment_method:m}),/逾時未付款/);
 assert.match(read('account.mjs'),/o\.auto_cancelled\?\(CLOCK_METHODS\.includes\(o\.payment_method\)\?tr\('期限內未收到付款回報/);
});
