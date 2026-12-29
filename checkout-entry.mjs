import {pageStorage} from './page-storage.mjs';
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
// 同一頁可能讀好幾次（恢復連線後會重讀），用 page 記住順序：
// 成功的結果，只要沒有「更晚送出、而且已成功」的，就立刻套用；失敗不蓋掉任何成功的結果。
// sent：送出幾次；ok：已套用的是第幾次；failed：失敗的是第幾次；on：畫面目前是不是已開放結帳。
// 讀到過，但之後送出的那次失敗：值先留著，用 onBehind(true) 請呼叫端再試；只有更晚送出的成功才會取消。
export function createCheckoutEntry(){const page={sent:0,ok:0,failed:0,on:false};return options=>readEntry(page,options)}
export const initCheckoutEntry=options=>createCheckoutEntry()(options);
async function readEntry(page,{service=null,delay=null,store=pageStorage('localStorage'),now=Date.now,onEnabled=()=>{},onDisabled=()=>{},onState=()=>{},onConfig=()=>{},onBehind=()=>{}}={}){
 const turn=++page.sent,assumed=!page.ok&&rememberedCheckoutOpen(store,now());
 const show=open=>{if(open===page.on)return;page.on=open;if(open)onEnabled();else onDisabled()};
 if(assumed)show(true);
 let open=false,state='error',config=null;
 try{
  // With a remembered answer the check can wait until the catalog has loaded; without one, ask right away.
  const wait=delay??(assumed&&turn===1?1500:0);if(wait)await new Promise(r=>setTimeout(r,wait));
  const svc=service??createCheckoutService({session:pageStorage('sessionStorage'),local:pageStorage('localStorage')});
  config=await svc.call('config');
  open=config?.enabled===true;
  // 讀得到設定且明確 enabled=false 才算店主暫停；其他（讀不到、格式不對）都算載入失敗，文案不說「暫停」。
  state=open?'open':config&&config.enabled===false?'paused':'error';
 }catch{open=false}
 if(state==='error')page.failed=Math.max(page.failed,turn);
 const behind=()=>onBehind(page.ok>0&&page.failed>page.ok);
 if(state==='error'?page.ok||turn!==page.sent:turn<page.ok){behind();return page.on}
 if(state!=='error')page.ok=turn;
 if(config)onConfig(config);
 remember(store,open,now());
 show(open);
 onState(state);
 behind();
 return open;
}
