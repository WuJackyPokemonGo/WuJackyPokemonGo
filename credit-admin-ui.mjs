// 後台客人頁面的「購物餘額」：餘額、每筆增減，店主補償、更正、記錄退現金、退款歸還。資料庫還沒套用時什麼都不顯示。
// 客人只看到一個餘額；這裡分成「客人多付的現金」和「店家補償」。退現金只能從客人多付的現金扣，錢由店主自己退，這裡只記錄。
// 只有店主能操作；其他管理員只能看。系統自動發的（無卡存款差額）會標明，並列出按下確認收款的人。
import {taipeiShort} from './checkout-service.mjs';
import {nt} from './order-focus.mjs';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const order=e=>e.order_code?`訂單 ${e.order_code}`:'訂單';
export const CHANNELS=[['linepay','LINE Pay'],['jkopay','街口轉帳'],['transfer','轉到客人指定的帳戶']];
// [送給伺服器的動作, 額外欄位, 名稱]。更正分兩種來源，免得把客人的錢當成補償扣掉。
export const CREDIT_ACTIONS=[['grant',{},'店家補償（加）'],['overpaid',{},'客人多付的現金（加）'],['cash_out',{},'已退現金（扣）'],['restore',{},'退款歸還餘額（加回訂單用掉的）'],['adjust',{pool:'comp'},'更正店家補償（可加可減）'],['adjust',{pool:'cash'},'更正客人的現金（可加可減）']];
export function creditEntryText(e){const code=e.order_code?`（${order(e)}）`:'';return e.source==='round_up'?`無卡存款差額（${order(e)}）`:e.source==='overpaid'?`客人多付的現金${code}`:e.kind==='cash_out'?`已退現金・${CHANNELS.find(c=>c[0]===e.channel)?.[1]??e.channel}${code}`:e.source==='converted'?(e.kind==='grant'?'舊會員折扣轉入':'退回舊會員折扣'):e.kind==='hold'?`${order(e)} 折抵`:e.kind==='return'?`${order(e)} 取消，歸還`:e.kind==='restore'?`${order(e)} 退款，歸還`:e.kind==='adjust'?(e.cash?'店主更正・客人的現金':'店主更正・店家補償'):'店主補償'}
export const signed=n=>(n<0?'−':'+')+nt(Math.abs(n));
// 同時動到兩種來源的（下單折抵、歸還）才需要寫拆分。
export const splitText=e=>e.cash&&e.cash!==e.amount?`客人的現金 ${signed(e.cash)}、店家補償 ${signed(e.amount-e.cash)}`:'';
// 只有更正可以是負數；其他都填正數，扣掉的由系統記。
export function creditInput(kind,v){const s=String(v??'').trim().replace(/[−－]/g,'-').replace(/^[+＋]/,''),n=Number(s);if(!/^-?\d+$/.test(s)||n===0||Math.abs(n)>100000||kind!=='adjust'&&n<0)throw Error(kind==='adjust'?'更正金額請填不是 0 的整數，扣掉請加負號，例如 -30。':(kind==='grant'?'補償金額':'金額')+'請填 1 到 100000 的整數。');return n}
export function creditError(e){const m=String(e?.message??'');for(const [re,text] of [[/Only the owner/,'只有店主本人可以更改餘額。'],[/Not enough credit/,'餘額不夠扣，這次沒有更改。退現金只能扣「客人多付的現金」。請重新開啟客人頁面，看最新的餘額。'],[/More than the credit used/,'超過這張訂單還沒歸還的餘額，這次沒有更改。'],[/used no credit/,'這張訂單沒有用到購物餘額。'],[/Start the refund first/,'請先在訂單按「退款（改為退款處理中）」，再歸還餘額。還沒收款的訂單取消時會自動歸還。'],[/Order not found for this member/,'找不到這位會員的這張訂單，請核對訂單編號。'],[/Check the credit details/,'金額、方式、訂單編號或原因有誤，請檢查後再送出。']])if(re.test(m))return Error(text);return e}
export function initCredit({rpc,run,notify}){
 const call=(a,p)=>rpc('admin_member_credit',a,p).catch(e=>{throw creditError(e)}),missing=e=>['PGRST202','42883'].includes(e?.code);let off=false;
 function memberSection(m){const box=el('section',null,'member-credit');box.hidden=true;
  const draw=d=>{box.hidden=false;box.replaceChildren(el('h3','購物餘額'),el('p',`目前餘額 ${nt(d.balance)}`,'credit-balance'),el('p',`客人多付的現金 ${nt(d.cash)}・店家補償 ${nt(d.compensation)}`,'credit-pools'),el('p','沒有期限、沒有最低消費、可以分次用；下單先扣店家補償。店家補償不能換現金。還沒收款就取消會自動歸還；'+(d.refund_mode==='full'?'整筆退款會自動歸還，部分退款要自己按「退款歸還餘額」。':'已收款的退款要自己按「退款歸還餘額」。'),'muted'));
   if(!d.entries.length)box.append(el('p','還沒有任何紀錄。','muted'));
   for(const e of d.entries){const row=el('div',null,'discount-row');row.dataset.kind=e.kind;row.append(el('strong',signed(e.amount)),el('span',creditEntryText(e)),el('small',[taipeiShort(e.created_at),splitText(e),e.source==='order'&&e.kind!=='restore'?'':e.automatic?'系統自動'+(e.kind==='restore'?'歸還':'發放'+(e.created_by?`（${e.created_by} 確認收款）`:'')):e.created_by?'操作人 '+e.created_by:'',!e.automatic&&e.reason?'原因：'+e.reason:''].filter(Boolean).join('・')));box.append(row)}
   if(d.more){const b=el('button','看更早的紀錄','alt');b.type='button';b.onclick=()=>run(async()=>{const next=await call('list',{user_id:m.user_id,before:d.entries.at(-1).id});draw({...d,entries:[...d.entries,...next.entries],more:next.more})});box.append(b)}
   if(d.owner)box.append(form(m,draw,d))};
  const load=async()=>{if(off)return;let d;try{d=await rpc('admin_member_credit','list',{user_id:m.user_id})}catch(e){if(missing(e)){off=true;return}throw e}draw(d)};
  load().catch(()=>{box.hidden=false;box.replaceChildren(el('p','購物餘額暫時讀不到，不是 0 元。請關閉後再開一次。','muted'))});return box}
 function form(m,draw,now){const fold=el('details',null,'discount-give'),f=el('form'),field=(label,node)=>{const l=el('label',null,'member-edit-field');l.append(el('span',label),node);return l};let id=crypto.randomUUID();
  const kind=el('select'),amount=document.createElement('input'),reason=document.createElement('input'),how=el('select'),code=document.createElement('input');kind.name='kind';how.name='channel';
  CREDIT_ACTIONS.forEach(([v,x,t])=>{const o=el('option',t);o.value=v+(x.pool?':'+x.pool:'');kind.append(o)});for(const [v,t] of CHANNELS){const o=el('option',t);o.value=v;how.append(o)}
  Object.assign(amount,{name:'amount',type:'text',inputMode:'numeric',required:true,autocomplete:'off'});Object.assign(reason,{name:'reason',type:'text',required:true,minLength:2,maxLength:200});Object.assign(code,{name:'order_code',type:'text',autocomplete:'off',maxLength:40});
  const amountField=field('金額（NT$）',amount),howField=field('退現金的方式',how),codeField=field('訂單編號',code),tip=el('p','','muted credit-tip');
  const paint=()=>{const k=kind.value.split(':')[0];amountField.querySelector('span').textContent=k==='adjust'?'金額（NT$，扣掉請加負號，例如 -30）':'金額（NT$）';amount.inputMode=k==='adjust'?'text':'numeric';howField.hidden=k!=='cash_out';codeField.hidden=!['cash_out','overpaid','restore'].includes(k);code.required=k==='restore';codeField.querySelector('span').textContent='訂單編號'+(k==='restore'?'（必填）':'（有就填，方便對帳）');
   tip.textContent=k==='cash_out'?`請先把錢退給客人，再回來記錄。最多 ${nt(now.cash)}（客人多付的現金）。不要在原因裡寫客人的帳號。`:k==='overpaid'?'銀行真的多收到的錢才用這個；客人之後可以要求退現金。店家送的請用「店家補償」。':k==='restore'?'只能加回這張訂單用掉、還沒歸還的部分。':''};kind.onchange=paint;paint();
  const send=el('button','送出');send.type='submit';f.append(field('類型',kind),amountField,howField,codeField,field('原因（必填，只有後台看得到）',reason),tip,send);fold.append(el('summary','補償、退現金或更正'),f);
  f.onsubmit=e=>{e.preventDefault();run(async()=>{const [k,pool]=kind.value.split(':'),n=creditInput(k,amount.value),why=reason.value.trim(),wj=codeField.hidden?'':code.value.trim(),label=CREDIT_ACTIONS.find(a=>a[0]===k&&a[1].pool===pool)[2].replace(/（.*/,'');if(why.length<2)throw Error('請填寫原因（至少 2 個字）。');if(k==='restore'&&!wj)throw Error('請填寫訂單編號。');
   const change=k==='cash_out'?-n:n;
   if(!confirm(`確定「${label}」？\n會員：${m.line_name}（${m.email}）\n餘額 ${signed(change)}${k==='cash_out'?`\n方式：${CHANNELS.find(c=>c[0]===how.value)[1]}\n請確認錢已經退給客人，這裡不會付款。`:''}${wj?`\n訂單：${wj}`:''}\n原因：${why}`))return;
   // 沒收到回應時 id 不換，再按一次也只會記一筆。
   const d=await call(k,{id,user_id:m.user_id,amount:n,reason:why,...(pool?{pool}:{}),...(k==='cash_out'?{channel:how.value}:{}),...(wj?{order_code:wj}:{})});id=crypto.randomUUID();notify(`餘額已更新：${signed(change)}，目前 ${nt(d.balance)}。`);draw(d)})};
  return fold}
 return {memberSection,clear(){off=false}}}
