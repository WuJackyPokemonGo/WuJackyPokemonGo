import test from 'node:test';import assert from 'node:assert/strict';
import {discordText} from '../supabase/production/store-maintenance/worker.mjs';
test('正式站通知文字：轉帳／匯款、無卡存款第二家、8591 台灣區／香港區',()=>{
 const t=x=>discordText({type:'checkout_order',code:'WJ-1',amount:100,units:1,line_name:'x',at:'2026/12/06 20:00',...x});
 assert.match(t({method:'bank'}),/｜轉帳／匯款｜/);assert.match(t({method:'cardless2'}),/｜無卡存款（第二家）｜/);
 assert.match(t({method:'p8591',p8591_member:'1'}),/｜8591 台灣區｜/,'no region = Taiwan');
 assert.match(t({method:'p8591',p8591_region:'hk',p8591_member:'1'}),/｜8591 香港區｜/);
 assert.match(discordText({type:'checkout_payment_report',code:'WJ-1',amount:100,total:100,method:'cardless2',units:1,line_name:'x',at:'a'}),/無卡存款（第二家）/);
 assert.doesNotMatch(t({method:'bank'}),/台幣轉帳|專屬賣場｜/);
});
test('正式站通知文字：海外付款方式與待聯繫提醒',()=>{
 const t=x=>discordText({type:'checkout_order',code:'WJ-1',amount:100,units:1,line_name:'x',at:'a',...x});
 assert.match(t({method:'payme'}),/｜港幣 PayMe｜/);assert.match(t({method:'payme'}),/按「已聯繫」/);assert.match(t({method:'binance'}),/｜美元 Binance｜/);
 assert.doesNotMatch(t({method:'bank'}),/已聯繫/);
 const w=discordText({type:'checkout_contact_waiting',code:'WJ-2',line_name:'y',method:'tng',hours:13});
 assert.match(w,/海外單待聯繫提醒 WJ-2/);assert.match(w,/令吉 TNG｜已等候 13 小時/);
});
