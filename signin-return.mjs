// 結帳 ⇄ 登入的往返網址。只認固定的值，不接受任意網址；立即購買（buy=now）和網址指定的語言一起帶著，
// 登入後才會回到同一次購買，不會變成結帳整個購物車。商品和數量仍在這個分頁的 sessionStorage（buy-now.mjs）。
import {supportedLocales} from './storefront-locale.mjs';
function link(page,fixed,search){const from=new URLSearchParams(search),to=new URLSearchParams(fixed),lang=from.get('lang');
 if(from.get('buy')==='now')to.set('buy','now');if(supportedLocales.includes(lang))to.set('lang',lang);const q=to.toString();return page+(q?'?'+q:'')}
export const signInURL=search=>link('account.html',{next:'checkout'},search);
export const checkoutURL=search=>link('checkout.html',{},search);
export const wantsCheckout=search=>new URLSearchParams(search).get('next')==='checkout';
