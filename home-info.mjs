// 首頁「付款、交付與保固」的付款方式：只列結帳設定目前開放的台灣付款方式，名稱和購買須知同一份。
// 其他文字放在 index.html，只寫條款已有的：交付＝第 11 條（8591、海外＝第 9 條），保固＝第 13 條。條款改了要一起核對。
import {TAIWAN_METHODS,CHECKOUT_ENDPOINT} from './checkout-service.mjs';
import {SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
// 回傳中文名稱清單；讀不到、格式不對、結帳沒開放都回 null（畫面維持「以結帳頁為準」，不猜）。
export function openPayments(config){
 if(config?.enabled!==true||!Array.isArray(config.payment_methods))return null;
 const names=[...new Set(TAIWAN_METHODS.filter(([id])=>config.payment_methods.includes(id)).map(([,zh])=>zh))];return names.length?names:null;
}
// 伺服器的回應是 {data:設定}，和 checkout-service 的 call() 一樣取 data。
export async function readPayments(fetcher=fetch){
 try{const r=await fetcher(CHECKOUT_ENDPOINT,{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({action:'config',payload:{}}),signal:AbortSignal.timeout(15000)});return r.ok?openPayments((await r.json())?.data):null}catch{return null}
}
// 往下滑、接近這一區才讀設定，一頁只讀一次。回傳重畫函式（切換語言時用）。
export function initHomeInfo({t,locale,whenNear,read=readPayments,doc=document}){
 const host=doc.getElementById('homeInfo'),fixed=doc.getElementById('payDefault'),list=doc.getElementById('payOpen');if(!host||!fixed||!list)return ()=>{};
 let names=null;
 const render=()=>{if(!names)return;list.textContent=names.map(n=>t(n).replace('LINE Pay','LINE\u00a0Pay')).join(['zh','ja'].includes(locale())?'、':', ');list.hidden=false;fixed.hidden=true};
 // 停在第一屏的人不讀：往下滑過才開始看這一區近不近。
 const watch=()=>whenNear(host,async()=>{names=await read();render()}),win=doc.defaultView;
 if(win.scrollY>0)watch();else win.addEventListener('scroll',watch,{once:true,passive:true});
 return render;
}
