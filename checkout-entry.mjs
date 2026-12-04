import {createCheckoutService} from './checkout-service.mjs';
// Learn whether self-checkout is open; the cart (storefront.mjs) owns the button and decides per cart
// whether it can be used, so customers never land on a closed page or a cart checkout will refuse.
export async function initCheckoutEntry({service=null,delay=1500,onEnabled=()=>{}}={}){
 try{
  await new Promise(r=>setTimeout(r,delay));
  const svc=service??createCheckoutService({session:sessionStorage,local:localStorage});
  const config=await svc.call('config');
  if(!config||config.enabled!==true)return false;
  onEnabled();return true;
 }catch{return false}
}
