// 折扣的顯示用計算。和資料庫 private.discount_payable 同一個算法；min 是最低消費，商品合計沒到就不折（回傳原金額）。真正的金額一律由伺服器算，這裡算的只拿來顯示和比對。
export const discountPayable=(kind,value,subtotal,min=1)=>subtotal<(min||1)?subtotal:Math.max(1,kind==='percent'?Math.floor(subtotal*(100-value)/100):subtotal-value);
const alive=(iso,now)=>!iso||Date.parse(iso)>now;
export const siteDiscount=(discounts,now=Date.now())=>discounts?.site&&alive(discounts.site.ends_at,now)?discounts.site:null;
// 不疊加，用折最多的；一樣多用全館的。沒有折到錢就回 null。
export function bestDiscount(discounts,subtotal,now=Date.now()){if(!discounts||!Number.isSafeInteger(subtotal)||subtotal<1)return null;
 const site=siteDiscount(discounts,now),make=(source,d)=>{const payable=discountPayable(d.kind,d.value,subtotal,d.min_spend);return {source,...(d.id?{id:d.id}:{}),kind:d.kind,value:d.value,original:subtotal,amount:subtotal-payable,payable}};
 let best=site?make('site',{kind:'percent',value:site.percent,min_spend:site.min_spend}):null;
 for(const d of discounts.personal||[]){if(!alive(d.expires_at,now))continue;const x=make('personal',d);if(!best||x.payable<best.payable)best=x}
 return best&&best.amount>0?best:null}
// 下單時送給伺服器比對的內容：客人看到的是哪一種折扣、應付多少。
export const discountSeen=(best,subtotal)=>best?{source:best.source,payable:best.payable,...(best.id?{id:best.id}:{})}:{source:'none',payable:subtotal};
// 折掉 5% → 95 折；折掉 10% → 9 折。
export const foldText=percent=>{const p=100-percent;return (p%10?p:p/10)+' 折'};
export function discountName(d){const own=d.source==='personal',rate=d.kind==='percent';
 return [(own?'個人折扣':'全館')+(rate?' '+foldText(d.value):''),(own?'Personal discount':'Storewide')+(rate?` ${d.value}% off`:'')]}
export const sameDiscount=(a,b)=>!!a&&!!b&&a.source===b.source&&a.payable===b.payable&&(a.id??null)===(b.id??null);
