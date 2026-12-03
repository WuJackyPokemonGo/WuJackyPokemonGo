import {t,localeTag} from './storefront-locale.mjs';
import {applyContactLink} from './contact.mjs';

export const CHECKOUT_CLOSED_TEXT='自助下單尚未開放，請透過官方 LINE 詢價';
export const CHECKOUT_CLOSED_BUTTON='前往官方 LINE';

// The storefront switch closes checkout.html. The separate preview page keeps its demo flow.
export const checkoutPageClosed=(entry,preview)=>entry!==true&&preview!==true;

export function applyCheckoutClosed(doc=document){
 doc.body.classList.add('checkout-closed');
 doc.documentElement.lang=localeTag();
 const panel=doc.getElementById('checkoutClosed');
 for(const child of doc.querySelector('main').children) child.hidden=child!==panel;
 for(const dialog of doc.querySelectorAll('dialog')) dialog.hidden=true;
 for(const extra of [doc.querySelector('header'),doc.querySelector('footer')]) if(extra) extra.hidden=true;
 panel.hidden=false;
 doc.getElementById('checkoutClosedText').textContent=t(CHECKOUT_CLOSED_TEXT);
 applyContactLink(doc.getElementById('checkoutClosedLine'),t(CHECKOUT_CLOSED_BUTTON));
}
