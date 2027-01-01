import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeDocument,fakeStorage} from './fake-dom.mjs';
import {initFinanceUI} from '../finance-ui.mjs';

async function paint({detail,fail=false}={}){
 const doc=fakeDocument([]);
 const form=doc.createElement('form');form.elements={fee_twd:{addEventListener(){}},fee_mode:{},fee_rule_version:{}};form.addEventListener=()=>{};
 const ids={orderForm:form};
 const old={};
 const g={document:new Proxy(doc,{get(t,k){if(k==='getElementById')return id=>ids[id]||t.getElementById(id)||(t.body.append(Object.assign(doc.createElement(id==='feeRuleChannel'?'select':'div'),{id})),t.body.children.at(-1));return t[k]}}),window:{localStorage:fakeStorage()}};
 for(const k of Object.keys(g)){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:g[k],configurable:true,writable:true})}
 try{
  const opened=[];
  const client={rpc:async(fn)=>{if(fn!=='admin_checkout')return {data:null};if(fail)return {error:{message:'detail failed'}};return {data:{credit_refund:detail}}}};
  const ui=initFinanceUI({client,run:f=>f(),notify(){},operations:{service:{payments:async()=>[]},openOrder:id=>opened.push(id),perform:async()=>({})},getProducts:()=>[]});
  const body=doc.createElement('div'),actions=doc.createElement('div');
  await ui.extendOrder({id:'o1',status:'refunded',updated_at:'v1',public_subtotal_twd:630,private_adjustments_twd:0,received_amount_twd:600,refund_amount_twd:0,refund_resume_status:null},body,actions);
  return {text:body.textContent+' '+actions.textContent,buttons:[...body.querySelectorAll('button'),...actions.querySelectorAll('button')].map(b=>b.textContent),opened};
 }finally{for(const k of Object.keys(g)){if(old[k])Object.defineProperty(globalThis,k,old[k]);else delete globalThis[k]}}
}

test('人工結案的訂單顯示系統退款流水帳和人工金額',async()=>{
 const {text,buttons}=await paint({detail:{manual_close:{cash_amount:600,credit_amount:30,reference:'manual-1',note:'已退',closed_by:'owner',closed_at:'2027-01-01T00:00:00Z'}}});
 assert.match(text,/系統退款流水帳金額 NT\$ 0/);
 assert.match(text,/人工退現金 NT\$ 600/);
 assert.match(text,/人工歸還餘額 NT\$ 30/);
 assert.match(text,/已人工結案，請勿重複退款/);
 assert.equal(buttons.includes('記錄一筆退款'),false);
});

test('退款明細讀取失敗時不顯示實退 0，也不出現記錄退款',async()=>{
 const {text,buttons,opened}=await paint({fail:true});
 assert.match(text,/退款資料讀取失敗，請重新整理/);
 assert.doesNotMatch(text,/累計實退/);
 assert.doesNotMatch(text,/系統退款流水帳金額 NT\$ 0/);
 assert.equal(buttons.includes('記錄一筆退款'),false);
 assert.ok(buttons.includes('重試'));
});
