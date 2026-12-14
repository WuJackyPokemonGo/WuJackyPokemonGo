import {createCheckoutService} from './checkout-service.mjs';
// Learn whether self-checkout is open; the cart (storefront.mjs) owns the button and decides per cart
// whether it can be used, so customers never land on a closed page or a cart checkout will refuse.
// The last answer is remembered for a day, so returning visitors see 「立即購買」 in the first render instead of
// the cards being redrawn about two seconds later (Jacky 12/11). The live answer still wins: if checkout has
// closed meanwhile, onDisabled removes the buttons, and checkout.html checks again before any order.
export const CHECKOUT_OPEN_KEY='wj_checkout_open_v1';
const REMEMBER_MS=24*60*60*1000;
export function rememberedCheckoutOpen(store,now=Date.now()){
 try{const v=JSON.parse(store?.getItem(CHECKOUT_OPEN_KEY)||'null');return v?.open===true&&Number.isFinite(v.at)&&now-v.at>=0&&now-v.at<REMEMBER_MS}catch{return false}
}
function remember(store,open,now){try{if(open)store?.setItem(CHECKOUT_OPEN_KEY,JSON.stringify({open:true,at:now}));else store?.removeItem(CHECKOUT_OPEN_KEY)}catch{}}
export async function initCheckoutEntry({service=null,delay=null,store=globalThis.localStorage,now=Date.now,onEnabled=()=>{},onDisabled=()=>{},onConfig=()=>{}}={}){
 const assumed=rememberedCheckoutOpen(store,now());
 if(assumed)onEnabled();
 let open=false;
 try{
  // With a remembered answer the check can wait until the catalog has loaded; without one, ask right away.
  const wait=delay??(assumed?1500:0);if(wait)await new Promise(r=>setTimeout(r,wait));
  const svc=service??createCheckoutService({session:sessionStorage,local:localStorage});
  const config=await svc.call('config');
  open=config?.enabled===true;
  // The same answer carries the trade terms; the catalog's 「購買須知」 shows them without a second request.
  try{onConfig(config)}catch{}
 }catch{open=false}
 remember(store,open,now());
 if(open&&!assumed)onEnabled();
 if(!open&&assumed)onDisabled();
 return open;
}
