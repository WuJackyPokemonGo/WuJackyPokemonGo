// 「需要私訊確認」八種外語都要說出「傳訊息給我們」；付款期限的西、葡文要說付清全額。
import test from 'node:test';
import assert from 'node:assert/strict';
import {t} from '../storefront-locale.mjs';
import {foreignDeadline} from '../checkout-deadline-text.mjs';
const ASK={en:/message us/i,ja:/メッセージ/,ko:/메시지/,vi:/nhắn tin/i,th:/ทักแชท/,id:/chat kami/i,es:/escríbenos/i,pt:/envie mensagem/i};
test('待確認商品：八種外語都說要傳訊息，而且句子夠短',()=>{for(const [lang,say] of Object.entries(ASK)){const s=t('⚪ 需要私訊確認價格或數量',lang);assert.match(s,say,lang);assert.match(s,/^⚪ /,lang);assert.ok(s.length<=52,lang+' '+s.length)}});
test('付款期限：西、葡文說付清全額，數字照結帳設定',()=>{const c={hold_minutes:60,report_grace_minutes:30};assert.match(foreignDeadline(c,'es'),/paga el importe total en un plazo de 1 hora/);assert.match(foreignDeadline(c,'pt'),/pague o valor total em até 1 hora/)});
