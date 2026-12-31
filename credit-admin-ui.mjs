// 後台客人頁面的「補償餘額」：餘額、每筆增減，店主手動補償和更正。資料庫還沒套用時什麼都不顯示。
// 只有店主能補償、更正；其他管理員只能看。系統自動發的（無卡存款差額）會標明，並列出按下確認收款的人。
import {taipeiShort} from './checkout-service.mjs';
import {nt} from './order-focus.mjs';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const order=e=>e.order_code?`訂單 ${e.order_code}`:'訂單';
export function creditEntryText(e){return e.source==='round_up'?`無卡存款差額（${order(e)}）`:e.source==='converted'?(e.kind==='grant'?'舊會員折扣轉入':'退回舊會員折扣'):e.kind==='hold'?`${order(e)} 折抵`:e.kind==='return'?`${order(e)} 取消，歸還`:e.kind==='adjust'?'店主更正':'店主補償'}
export const signed=n=>(n<0?'−':'+')+nt(Math.abs(n));
// 補償只能是正數；更正可以加也可以減，不能是 0。
export function creditInput(kind,v){const s=String(v??'').trim().replace(/[−－]/g,'-').replace(/^[+＋]/,''),n=Number(s);if(!/^-?\d+$/.test(s)||n===0||Math.abs(n)>100000||kind==='grant'&&n<0)throw Error(kind==='grant'?'補償金額請填 1 到 100000 的整數。':'更正金額請填不是 0 的整數，扣掉請加負號，例如 -30。');return n}
export function creditError(e){const m=String(e?.message??'');if(/Only the owner/.test(m))return Error('只有店主本人可以補償或更正餘額。');if(/Not enough credit/.test(m))return Error('餘額不夠扣，這次沒有更改。請重新開啟客人頁面，看最新的餘額。');if(/Check the credit details/.test(m))return Error('金額或原因有誤，請檢查後再送出。');return e}
export function initCredit({rpc,run,notify}){
 const call=(a,p)=>rpc('admin_member_credit',a,p).catch(e=>{throw creditError(e)}),missing=e=>['PGRST202','42883'].includes(e?.code);let off=false;
 function memberSection(m){const box=el('section',null,'member-credit');box.hidden=true;
  const draw=d=>{box.hidden=false;box.replaceChildren(el('h3','補償餘額'),el('p',`目前餘額 ${nt(d.balance)}`,'credit-balance'),el('p','沒有期限、沒有最低消費、可以分次用，不能換現金。訂單取消會自動歸還；已收款的退款不會自動歸還，要用「更正」處理。','muted'));
   if(!d.entries.length)box.append(el('p','還沒有任何紀錄。','muted'));
   for(const e of d.entries){const row=el('div',null,'discount-row');row.dataset.kind=e.kind;row.append(el('strong',signed(e.amount)),el('span',creditEntryText(e)),el('small',[taipeiShort(e.created_at),e.source==='order'?'':e.automatic?'系統自動發放'+(e.created_by?`（${e.created_by} 確認收款）`:''):e.created_by?'操作人 '+e.created_by:'',e.source==='manual'?'原因：'+e.reason:''].filter(Boolean).join('・')));box.append(row)}
   if(d.owner)box.append(form(m,draw))};
  const load=async()=>{if(off)return;let d;try{d=await rpc('admin_member_credit','list',{user_id:m.user_id})}catch(e){if(missing(e)){off=true;return}throw e}draw(d)};
  load().catch(()=>{box.hidden=false;box.replaceChildren(el('p','補償餘額暫時讀不到，請關閉後再開一次。','muted'))});return box}
 function form(m,draw){const fold=el('details',null,'discount-give'),f=el('form'),field=(label,node)=>{const l=el('label',null,'member-edit-field');l.append(el('span',label),node);return l};let id=crypto.randomUUID();
  const kind=el('select'),amount=document.createElement('input'),reason=document.createElement('input');kind.name='kind';for(const [v,t] of [['grant','補償（加）'],['adjust','更正（可加可減）']]){const o=el('option',t);o.value=v;kind.append(o)}
  Object.assign(amount,{name:'amount',type:'text',inputMode:'numeric',required:true,autocomplete:'off'});Object.assign(reason,{name:'reason',type:'text',required:true,minLength:2,maxLength:200});
  const amountField=field('金額（NT$）',amount);kind.onchange=()=>{amountField.querySelector('span').textContent=kind.value==='grant'?'金額（NT$）':'金額（NT$，扣掉請加負號，例如 -30）';amount.inputMode=kind.value==='grant'?'numeric':'text'};
  const send=el('button','送出');send.type='submit';f.append(field('類型',kind),amountField,field('原因（必填，只有後台看得到）',reason),send);fold.append(el('summary','補償或更正'),f);
  f.onsubmit=e=>{e.preventDefault();run(async()=>{const n=creditInput(kind.value,amount.value),why=reason.value.trim();if(why.length<2)throw Error('請填寫原因（至少 2 個字）。');
   if(!confirm(`確定${kind.value==='grant'?'補償':'更正'}「${m.line_name}」（${m.email}）的餘額 ${signed(n)}？\n原因：${why}`))return;
   // 沒收到回應時 id 不換，再按一次也只會記一筆。
   const d=await call(kind.value,{id,user_id:m.user_id,amount:n,reason:why});id=crypto.randomUUID();notify(`餘額已更新：${signed(n)}，目前 ${nt(d.balance)}。`);draw(d)})};
  return fold}
 return {memberSection,clear(){off=false}}}
