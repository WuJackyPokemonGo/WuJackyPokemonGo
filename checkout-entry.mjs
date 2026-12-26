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
// 恢復連線時會再讀一次：只有最後一次的結果算數，較早送出、較晚才失敗的不能蓋掉。
let latest=0;
export async function initCheckoutEntry({service=null,delay=null,store=globalThis.localStorage,now=Date.now,onEnabled=()=>{},onDisabled=()=>{},onState=()=>{},onConfig=()=>{}}={}){
 const turn=++latest,assumed=rememberedCheckoutOpen(store,now());
 if(assumed)onEnabled();
 let open=false,state='error';
 try{
  // With a remembered answer the check can wait until the catalog has loaded; without one, ask right away.
  const wait=delay??(assumed?1500:0);if(wait)await new Promise(r=>setTimeout(r,wait));
  const svc=service??createCheckoutService({session:sessionStorage,local:localStorage});
  const config=await svc.call('config');if(turn!==latest)return false;
  open=config?.enabled===true;
  onConfig(config);
  // 讀得到設定且明確 enabled=false 才算店主暫停；其他（讀不到、格式不對）都算載入失敗，文案不說「暫停」。
  state=open?'open':config&&config.enabled===false?'paused':'error';
 }catch{open=false}
 if(turn!==latest)return false;
 remember(store,open,now());
 if(open&&!assumed)onEnabled();
 if(!open&&assumed)onDisabled();
 onState(state);
 return open;
}
