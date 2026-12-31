// 後台折扣：客人頁面的「送折扣」、設定頁的全館折扣開關。資料庫還沒套用折扣時，客人頁面什麼都不顯示。
// 只有店主能送、收回、開關；其他管理員只能看。金額規則在資料庫，這裡不計算訂單金額。
import {foldText} from './discounts.mjs';
import {taipeiShort} from './checkout-service.mjs';
import {taipeiTimestamp} from './operations-service.mjs';
import {isoToTaipeiInput} from './payment-timing.mjs';
import {nt} from './order-focus.mjs';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const STATE={unused:['未使用','green'],used:['已使用','gray'],expired:['已過期','gray'],revoked:['已收回','gray']};
export const discountText=d=>d.kind==='percent'?foldText(d.value):'折 '+nt(d.value);
// 店主填的是「打幾折」：95＝95 折、90＝9 折。資料庫記的是折掉幾 %。
export function foldInput(v){const s=String(v??'').trim();if(!/^\d+$/.test(s)||Number(s)<10||Number(s)>99)throw Error('折數請填 10 到 99：95 折填 95，9 折填 90。');return 100-Number(s)}
export function amountInput(v){const s=String(v??'').trim();if(!/^\d+$/.test(s)||Number(s)<1||Number(s)>100000)throw Error('折多少元請填 1 到 100000 的整數。');return Number(s)}
const until=v=>v?taipeiTimestamp(v):null;
export function discountError(e){const m=String(e?.message??'');if(/Only the owner/.test(m))return Error('只有店主本人可以送折扣或開關全館折扣。');if(/already used/.test(m))return Error('這張折扣已經用掉，不能收回。');if(/end time has passed/.test(m))return Error('使用期限已經過了，請重新選擇。');if(/Settings changed/.test(m))return Error('全館折扣剛才在別的畫面改過，請重新讀取再改。');if(/Check the discount/.test(m))return Error('折扣內容有誤，請檢查折數、時間和文字。');return e}
const input=(label,name,type,extra={})=>{const l=el('label',null,'member-edit-field'),i=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.name=name;Object.assign(i,extra);l.append(el('span',label),i);return l};
// 訂單詳情：原價、折扣、應付。
// credit：下單時用掉的補償餘額，排在折扣後面。
export function orderDiscountRows(d,credit=null){const used=credit?.used>0;if(!d&&!used)return null;const box=el('dl',null,'order-discount');for(const [k,v] of [['原價',nt(d?.original??credit.before)],...(d?[[(d.source==='personal'?'個人折扣':'全館折扣')+(d.kind==='percent'?`（${foldText(d.value)}）`:''),'−'+nt(d.amount)]]:[]),...(used?[['補償餘額','−'+nt(credit.used)]]:[]),['應付',nt(used?credit.payable:d.payable)]]){const r=el('div');r.append(el('dt',k),el('dd',v));box.append(r)}return box}
export const refundWarning=(d,received,credit=null)=>d||credit?.used>0||credit?.given?`${d?`這張單有折扣：原價 ${nt(d.original)}，折 ${nt(d.amount)}。`:''}${credit?.used>0?`這張單用了補償餘額 ${nt(credit.used)}，退款不會自動歸還，要歸還請到會員頁用「更正」加回並寫原因。`:''}${credit?.given?`多存的 ${nt(credit.extra)} 已轉補償餘額，退款不會自動收回。`:''}只退部分商品時，請照客人實際付的金額人工核對，不要照原價退；退款總額不能超過實收 ${nt(received)}。`:null;
export function initDiscounts({rpc,run,notify}){
 const call=(a,p)=>rpc('admin_discounts',a,p).catch(e=>{throw discountError(e)}),missing=e=>['PGRST202','42883'].includes(e?.code);let status=null;
 async function ready(){if(status===null)try{status=await rpc('admin_discounts','status')}catch(e){if(!missing(e))throw e;status=false}return status}
 // 客人頁面的折扣區塊。資料庫沒套用就不留任何文字。
 function memberSection(m){const box=el('section',null,'member-discounts');box.hidden=true;
  const load=async()=>{const s=await ready();if(!s)return;const list=await call('list',{user_id:m.user_id});if(!box.isConnected)return;box.hidden=false;box.replaceChildren(el('h3','折扣'));
   if(!list.length)box.append(el('p','還沒送過折扣。','muted'));
   for(const d of list){const row=el('div',null,'discount-row'),[label,tone]=STATE[d.state]||[d.state,'gray'];row.dataset.state=d.state;
    row.append(el('span',label,'status-pill tone-'+tone),el('strong',discountText(d)),el('small',[d.expires_at?'期限 '+taipeiShort(d.expires_at):'沒有期限',d.order_code?'用在 '+d.order_code:'','原因：'+d.reason].filter(Boolean).join('・')));
    if(s.owner&&d.state==='unused'){const b=el('button','收回','alt');b.type='button';b.onclick=()=>{if(!confirm(`確定要收回「${discountText(d)}」？客人之後結帳就不能用。`))return;run(async()=>{await call('revoke',{id:d.id});notify('已收回折扣。');await load()})};row.append(b)}
    box.append(row)}
   if(s.owner)box.append(giveForm(m,load))};
  load().catch(()=>{box.hidden=false;box.replaceChildren(el('p','折扣資料暫時讀不到，請關閉後再開一次。','muted'))});return box}
 function giveForm(m,done){const fold=el('details',null,'discount-give'),form=el('form');fold.append(el('summary','送折扣'),form);let id=crypto.randomUUID();
  const kind=el('select');kind.name='kind';for(const [v,t] of [['fixed','折固定金額'],['percent','打折']]){const o=el('option',t);o.value=v;kind.append(o)}
  const kindField=el('label',null,'member-edit-field');kindField.append(el('span','折扣方式'),kind);const value=input('折多少元（NT$）','value','number',{min:1,max:100000,step:1,required:true,inputMode:'numeric'});
  kind.onchange=()=>{const p=kind.value==='percent',i=value.querySelector('input');value.querySelector('span').textContent=p?'打幾折（95 折填 95，9 折填 90）':'折多少元（NT$）';i.min=p?10:1;i.max=p?99:100000;i.value=''};
  form.append(kindField,value,input('使用期限（台灣時間，可不填）','expires_at','datetime-local'),input('原因（只有後台看得到）','reason','text',{required:true,minLength:2,maxLength:200}),el('p','只能用一次，客人登入後結帳會自動套用。和全館折扣不會疊加，用折最多的那個。','muted'));
  const send=el('button','送出折扣');send.type='submit';form.append(send);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const v=Object.fromEntries(new FormData(form)),p={id,user_id:m.user_id,kind:v.kind,value:v.kind==='percent'?foldInput(v.value):amountInput(v.value),expires_at:until(v.expires_at),reason:String(v.reason).trim()};
   if(p.reason.length<2)throw Error('請填寫原因。');
   if(!confirm(`確定送給「${m.line_name}」（${m.email}）：${discountText(p)}，${p.expires_at?'期限 '+taipeiShort(p.expires_at):'沒有期限'}，只能用一次？`))return;
   // 沒收到回應時 id 不換，再按一次也只會有一張。
   await call('issue',p);id=crypto.randomUUID();notify(`已送出折扣：${discountText(p)}。`);await done()})};
  return fold}
 // 設定頁：全館折扣。
 const site=el('section',null,'card site-discount-admin'),body=el('div'),open=el('button','讀取全館折扣設定');open.type='button';site.append(el('h3','全館折扣'),el('p','訪客和會員都適用，結帳時自動計算。海外付款不會自動折。','muted'),open,body);
 function renderSite(s){status=s;body.replaceChildren();const v=s.site||{},on=v.enabled===true,now=Date.now(),phase=!on?'目前關閉':s.active?'進行中':Date.parse(v.starts_at)>now?'已排定，還沒開始':'已結束';
  body.append(el('p',phase+(on?`：${foldText(v.percent)}，${taipeiShort(v.starts_at)} 到 ${taipeiShort(v.ends_at)}（台灣時間）`:''),'site-discount-state '+(s.active?'is-on':'')));
  if(!s.owner){body.append(el('p','只有店主本人可以開關全館折扣。','muted'));return}
  const form=el('form'),stamp=iso=>iso?isoToTaipeiInput(iso).slice(0,16):'';
  form.append(input('打幾折（95 折填 95，9 折填 90）','fold','number',{min:10,max:99,step:1,required:true,value:v.percent?100-v.percent:'',inputMode:'numeric'}),input('開始時間（台灣時間）','starts_at','datetime-local',{required:true,value:stamp(v.starts_at)}),input('結束時間（台灣時間）','ends_at','datetime-local',{required:true,value:stamp(v.ends_at)}),
   input('顯示文字（可不填，最多 60 字）','text','text',{maxLength:60,value:v.text||''}),el('p','這句話只會顯示在中文頁面；其他語言會顯示固定的翻譯說明（折數和結束時間）。','muted'));
  const save=el('button',on?'儲存修改':'開啟全館折扣');save.type='submit';form.append(save);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const f=Object.fromEntries(new FormData(form)),p={version:s.version,enabled:true,percent:foldInput(f.fold),starts_at:until(f.starts_at),ends_at:until(f.ends_at),text:String(f.text).trim()};
   if(Date.parse(p.ends_at)<=Math.max(Date.parse(p.starts_at),Date.now()))throw Error('結束時間要晚於開始時間，也要晚於現在。');
   if(!confirm(`確定開啟全館 ${foldText(p.percent)}？\n${taipeiShort(p.starts_at)} 到 ${taipeiShort(p.ends_at)}（台灣時間）\n例如 NT$ 1,000 的訂單會變成 ${nt(Math.floor(1000*(100-p.percent)/100))}。`))return;
   renderSite(await call('save_site',p));notify('全館折扣已儲存。')})};
  body.append(form);
  if(on){const off=el('button','關閉全館折扣','alt');off.type='button';off.onclick=()=>{if(!confirm('確定關閉全館折扣？已成立的訂單金額不變。'))return;run(async()=>{renderSite(await call('save_site',{version:s.version,enabled:false}));notify('全館折扣已關閉。')})};body.append(off)}}
 open.onclick=()=>run(async()=>{const s=await rpc('admin_discounts','status').catch(e=>{if(missing(e))return false;throw e});if(s)renderSite(s);else{status=false;body.replaceChildren(el('p','折扣資料庫尚未套用。','muted'))}});
 return {site,memberSection,clear(){status=null;body.replaceChildren()}}}
