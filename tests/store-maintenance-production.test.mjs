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
