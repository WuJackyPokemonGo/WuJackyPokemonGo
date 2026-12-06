import test from 'node:test';import assert from 'node:assert/strict';
import {p8591BriefLine,p8591MemberHint} from '../checkout-service.mjs';
test('8591 brief line states what the shop receives and the fee rule',()=>{
 assert.equal(p8591BriefLine(230,6,6)[0],'實收 NT$ 230（8591 手續費約 6%，百元內 NT$ 6，由買家負擔）');
 assert.equal(p8591BriefLine(0),null);
});
test('8591 member hint: empty shows nothing, 6-7 digits ✅, otherwise a hint',()=>{
 assert.equal(p8591MemberHint(''),null);
 assert.deepEqual(p8591MemberHint('123456'),{ok:true,text:['✅ 格式正確','✅ Looks right']});assert.equal(p8591MemberHint('1234567').ok,true);
 assert.equal(p8591MemberHint('12345').ok,false);assert.match(p8591MemberHint('12345').text[0],/5 位數/);
 assert.equal(p8591MemberHint('12345678').ok,false);assert.equal(p8591MemberHint('12a').text[0],'只能填數字');
});
