import {createCheckoutService} from './checkout-service.mjs';
import {SELF_CHECKOUT_ENTRY} from './site-config.mjs';
// The storefront switch stays off until checkout is ready for customers. When it is on, the
// button still appears only while the server says self-checkout is open, and it sits in the
// cart button stack (not loose at the bottom of the dialog).
export async function initCheckoutEntry({service=null,delay=1500,entry=SELF_CHECKOUT_ENTRY}={}){
 if(entry!==true)return false;
 try{
  await new Promise(r=>setTimeout(r,delay));
  const svc=service??createCheckoutService({session:sessionStorage,local:localStorage});
  const config=await svc.call('config');
  if(!config||config.enabled!==true)return false;
  const host=document.getElementById('checkoutEntry');
  if(!host)return false;
  const link=document.createElement('a');link.href='checkout.html';link.className='btn full';
  const text=()=>link.textContent=document.documentElement.lang.startsWith('en')?'Proceed to checkout':'前往自助下單';
  text();host.append(link);window.addEventListener('wj-language-change',text);return true;
 }catch{return false}
}
