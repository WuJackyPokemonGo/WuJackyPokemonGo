import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkoutPageClosed,applyCheckoutClosed,CHECKOUT_CLOSED_TEXT,CHECKOUT_CLOSED_BUTTON} from '../checkout-closed.mjs';
import {LINE_CONTACT_URL} from '../contact.mjs';
import {t,setLocale} from '../storefront-locale.mjs';
import {SELF_CHECKOUT_ENTRY} from '../site-config.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];

function element(tag){
 const attrs=new Map();
 const node={tag,hidden:false,textContent:'',dataset:{},children:[],classList:{list:[],add(c){this.list.push(c)}}};
 node.setAttribute=(k,v)=>attrs.set(k,v);
 node.removeAttribute=k=>attrs.delete(k);
 node.getAttribute=k=>attrs.has(k)?attrs.get(k):null;
 return node;
}
function page(){
 const nodes={
  checkoutClosed:element('section'),
  checkoutClosedText:element('p'),
  checkoutClosedLine:element('a'),
  header:element('header'),
  footer:element('footer'),
  orderForm:element('form'),
  paymentForm:element('form'),
  lookupForm:element('form'),
  signInNotice:element('div')
 };
 nodes.checkoutClosed.hidden=true;
 const main=element('main');
 main.children=[nodes.checkoutClosed,nodes.orderForm,nodes.paymentForm,nodes.lookupForm,nodes.signInNotice];
 const dialog=element('dialog');
 const doc={
  body:element('body'),
  documentElement:{lang:''},
  querySelector(sel){return sel==='main'?main:sel==='header'?nodes.header:sel==='footer'?nodes.footer:null},
  querySelectorAll(sel){return sel==='dialog'?[dialog]:[]},
  getElementById(id){return nodes[id]}
 };
 return {doc,nodes,dialog};
}

test('the checkout page stays closed until the storefront switch is on; the preview page is left alone',()=>{
 assert.equal(SELF_CHECKOUT_ENTRY,false);
 assert.equal(checkoutPageClosed(false,false),true);
 assert.equal(checkoutPageClosed(undefined,false),true);
 assert.equal(checkoutPageClosed(true,false),false);
 assert.equal(checkoutPageClosed(false,true),false,'preview keeps the existing demo flow');
});

test('a closed checkout page shows only the notice and the official LINE button, and does not call the network',()=>{
 const calls=[];
 const previous=globalThis.fetch;
 globalThis.fetch=(...args)=>{calls.push(args);throw Error('network')};
 try{
  setLocale('zh');
  const {doc,nodes,dialog}=page();
  applyCheckoutClosed(doc);
  assert.equal(calls.length,0);
  assert.ok(doc.body.classList.list.includes('checkout-closed'));
  assert.equal(nodes.checkoutClosed.hidden,false);
  assert.equal(nodes.checkoutClosedText.textContent,CHECKOUT_CLOSED_TEXT);
  assert.equal(nodes.checkoutClosedLine.href,LINE_CONTACT_URL);
  assert.equal(nodes.checkoutClosedLine.target,'_blank');
  assert.equal(nodes.checkoutClosedLine.textContent,CHECKOUT_CLOSED_BUTTON);
  setLocale('ja');
  applyCheckoutClosed(doc);
  assert.equal(nodes.checkoutClosedText.textContent,t(CHECKOUT_CLOSED_TEXT,'ja'));
  assert.equal(nodes.checkoutClosedLine.textContent,t(CHECKOUT_CLOSED_BUTTON,'ja'));
  assert.equal(nodes.checkoutClosedLine.href,LINE_CONTACT_URL);
  assert.equal(calls.length,0);
  assert.equal(nodes.checkoutClosedLine.getAttribute('aria-disabled'),null);
  for(const id of ['orderForm','paymentForm','lookupForm','signInNotice']) assert.equal(nodes[id].hidden,true,id);
  assert.equal(dialog.hidden,true);
  assert.equal(nodes.header.hidden,true);
  assert.equal(nodes.footer.hidden,true);
 }finally{globalThis.fetch=previous}
});

test('the closed notice and LINE button are translated in all nine languages',()=>{
 const seenText=new Set(),seenButton=new Set();
 for(const lang of LANGS){
  const text=t(CHECKOUT_CLOSED_TEXT,lang),button=t(CHECKOUT_CLOSED_BUTTON,lang);
  assert.ok(text.trim()&&button.trim(),lang);
  if(lang!=='zh'){assert.notEqual(text,CHECKOUT_CLOSED_TEXT,lang);assert.notEqual(button,CHECKOUT_CLOSED_BUTTON,lang)}
  seenText.add(text);seenButton.add(button);
 }
 assert.equal(seenText.size,LANGS.length);
 assert.ok(seenButton.size>=7);
});

test('checkout.html wires the closed screen before any checkout request, and keeps the forms for when the switch is on',()=>{
 const src=read('checkout.mjs'),html=read('checkout.html');
 const gate=src.indexOf('checkoutPageClosed(SELF_CHECKOUT_ENTRY,preview)');
 const config=src.indexOf("service.call('config')");
 assert.ok(gate>0&&gate<config);
 assert.match(src,/if\(checkoutPageClosed\(SELF_CHECKOUT_ENTRY,preview\)\)\{applyCheckoutClosed\(document\);return\}/);
 assert.match(html,/id="checkoutClosed"/);
 assert.match(html,/id="checkoutClosedLine"[^>]*data-contact-line/);
 assert.match(html,/id="orderForm"/);
 assert.match(html,/id="paymentForm"/);
 assert.match(html,/id="lookupForm"/);
 assert.match(html,/id="signInNotice"/);
 const review=read('checkout-review.html');
 assert.equal(review,html.replace('<title>Wu Jacky｜自助下單</title>','<title>Wu Jacky｜自助下單流程預覽</title>').replace('<body>','<body data-preview="true">'));
});
