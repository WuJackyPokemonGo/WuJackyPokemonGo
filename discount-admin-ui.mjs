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
// 最低消費：不填就用預設（折 100 是滿 101；打折沒有最低消費）。折固定金額時一定要大於折扣金額。
export function minimumInput(kind,value,v){const s=String(v??'').trim();if(!s)return kind==='fixed'?value+1:1;const m=Number(s);if(!/^\d+$/.test(s)||m<1||m>1000000)throw Error('最低消費請填 1 到 1000000 的整數。');if(kind==='fixed'&&m<=value)throw Error(`最低消費要大於折扣金額：折 ${value} 元，至少填 ${value+1}。`);return m}
const least=m=>m>1?`滿 ${nt(m)}`:'沒有最低消費';
const until=v=>v?taipeiTimestamp(v):null;
export function discountError(e){const m=String(e?.message??'');if(/Only the owner/.test(m))return Error('只有店主本人可以送折扣或開關全館折扣。');if(/already used/.test(m))return Error('這張折扣已經用掉，不能收回。');if(/end time has passed/.test(m))return Error('使用期限已經過了，請重新選擇。');if(/Settings changed/.test(m))return Error('全館折扣剛才在別的畫面改過，請重新讀取再改。');if(/Check the minimum/.test(m))return Error('最低消費有誤：折固定金額時，要大於折扣金額。');if(/Check the discount/.test(m))return Error('折扣內容有誤，請檢查折數、時間和文字。');return e}
const input=(label,name,type,extra={})=>{const l=el('label',null,'member-edit-field'),i=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.name=name;Object.assign(i,extra);l.append(el('span',label),i);return l};
// 訂單詳情：原價、折扣、應付。
// credit：下單時用掉的購物餘額，排在折扣後面。
export function orderDiscountRows(d,credit=null){const used=credit?.used>0;if(!d&&!used)return null;const box=el('dl',null,'order-discount');for(const [k,v] of [['原價',nt(d?.original??credit.before)],...(d?[[(d.source==='personal'?'個人折扣':'全館折扣')+(d.kind==='percent'?`（${foldText(d.value)}）`:''),'−'+nt(d.amount)]]:[]),...(used?[['購物餘額','−'+nt(credit.used)]]:[]),['應付',nt(used?credit.payable:d.payable)]]){const r=el('div');r.append(el('dt',k),el('dd',v));box.append(r)}return box}
// 退款提醒。back 是伺服器算好的 credit_refund：這張單用了多少餘額、已歸還多少、多存轉成的餘額、客人還有多少可退現金。
// 沒有自動退款規則時（mode 是 manual）全部由店主操作，這裡只列出數字和步驟，避免少退或重複退。
export function refundWarning(d,received,credit=null,back=null){const used=back?back.used-back.restored:credit?.used??0,extra=credit?.given?Number(credit.extra):0;if(!d&&!(credit?.used>0)&&!extra)return null;
 return [d?`這張單有折扣：原價 ${nt(d.original)}，折 ${nt(d.amount)}。`:'',
  credit?.used>0?`這張單用了購物餘額 ${nt(credit.used)}${back?.restored?`，已歸還 ${nt(back.restored)}`:''}。${used>0?(back?.mode==='full'?'整筆退完並標成已退款時會自動歸還；只退部分時，':'退款不會自動歸還，')+`先記錄實際退款，再到會員頁用「退款歸還餘額」，最多 ${nt(used)}${back?.suggest>0&&back.suggest<used?`；照已退現金的比例，這次建議還 ${nt(back.suggest)}`:''}。還過之後就不能撤回退款，除非先扣回。`:''}`:'',
  extra?`客人多存的 ${nt(extra)} 已轉成購物餘額，不在這張單的實收裡，退款不會自動收回。${back?.cash_pending?`這張單有 ${nt(back.cash_pending)} 正在退現金，請到會員頁確認或取消。`:back?.cashed_out?`這張單已記錄退現金 ${nt(back.cashed_out)}，不要再退一次。`:`客人要連這 ${nt(extra)} 一起退現金時，先到會員頁按「退現金（先預留）」並填這張訂單編號，按「開始退款」之後才退錢${back?`（這張單這次最多可退 ${nt(back.cash_left)}，是照這張單的紀錄和會員現金總額算的上限，不代表這筆錢還單獨留著）`:''}。`}`:'',
  `只退部分商品時，請照客人實際付的金額人工核對，不要照原價退；這張單的退款總額不能超過實收 ${nt(received)}。`].join('')}
// 已取消的訂單用過餘額：說明餘額現在在哪裡，以及準時入帳、還要出貨時該怎麼做（這張單不能恢復）。
export function cancelledCreditNote(s,back){if(s?.status!=='cancelled'||!(back?.used>0))return null;
 return back.auto_returned?`這張單沒收款就取消，用掉的購物餘額 ${nt(back.used)} 已自動歸還，不能恢復。客人其實準時付款、有貨要出：請客人重新下單，並告訴客人不用再付一次，用原本那筆付款對新訂單後出貨；不要用「更正」扣客人的餘額。`
 :`這張單登記過收款、作廢後才取消，購物餘額 ${nt(back.used)} 不會自動歸還${back.restored>0?`，已人工歸還 ${nt(back.restored)}`:''}。${back.restored<back.used?'要還給客人，請到會員頁用「退款歸還餘額」。':''}`}
export function initDiscounts({rpc,run,notify}){
 const call=(a,p)=>rpc('admin_discounts',a,p).catch(e=>{throw discountError(e)}),missing=e=>['PGRST202','42883'].includes(e?.code);let current=null;
 // 送出後還沒在清單上看到的那一張：客人 → {編號, 內容}。同一張再送時沿用編號，資料庫只會記一次。
 const unseen=new Map();
 // 客人頁面的折扣區塊。資料庫沒套用就不留任何文字。回傳 {box,dispose}：會員視窗關閉時要呼叫 dispose。
 // 每個視窗自己讀設定、自己用，不共用；舊視窗晚到的回應不能改到別的視窗。
 function memberSection(m){current?.dispose();const box=el('section',null,'member-discounts'),self={box,dispose,user:m.user_id,refresh:()=>load(true)};box.hidden=true;current=self;
  let sent=0,applied=0,listBox=null,form=null,formKey='';
  const open=()=>current===self&&box.isConnected&&box.closest('dialog')?.open!==false;
  function dispose(){if(current===self)current=null}
  // 視窗已經關了：不說成功或失敗，直接通知（有會員名稱，不能當成錯誤去比對關鍵字）。現在開著的是同一位客人就重讀清單。
  const left=()=>{notify(`剛才關掉了「${m.line_name}」的視窗，折扣的動作可能已經完成。請先看這位客人的折扣清單，不要直接重送。`,true);if(current?.user===m.user_id)current.refresh().catch(()=>{});return false};
  const act=async(action,p)=>{try{await call(action,p)}catch(e){if(open())throw e;return left()}return open()||left()};
  // keep：只更新清單，店主正在填的表單留著（設定有變才重做）。
  async function load(keep=false){const n=++sent;let s,list;
   try{s=await rpc('admin_discounts','status');if(!s)return;list=await call('list',{user_id:m.user_id})}catch(e){if(!open()||missing(e))return;throw e}
   const last=unseen.get(m.user_id);if(last&&list.some(d=>d.id===last.id))unseen.delete(m.user_id);
   if(!open()||n<applied)return;applied=n;box.hidden=false;
   if(!listBox){listBox=el('div');box.replaceChildren(el('h3','折扣'),listBox)}listBox.replaceChildren();
   if(!list.length)listBox.append(el('p','還沒送過折扣。','muted'));
   for(const d of list){const row=el('div',null,'discount-row'),[label,tone]=STATE[d.state]||[d.state,'gray'];row.dataset.state=d.state;
    row.append(el('span',label,'status-pill tone-'+tone),el('strong',discountText(d)),el('small',[d.min_spend>1?least(d.min_spend):'',d.expires_at?'期限 '+taipeiShort(d.expires_at):'沒有期限',d.order_code?'用在 '+d.order_code:'','原因：'+d.reason].filter(Boolean).join('・')));
    if(s.owner&&d.state==='unused'){const b=el('button','收回','alt');b.type='button';b.onclick=()=>{if(!confirm(`確定要收回「${discountText(d)}」？客人之後結帳就不能用。`))return;run(async()=>{if(!await act('revoke',{id:d.id}))return;notify('已收回折扣。');await load()})};row.append(b)}
    listBox.append(row)}
   const key=`${!!s.owner}|${!!s.minimum}`;if(keep&&form&&key===formKey)return;
   form?.remove();form=null;formKey=key;if(s.owner){form=giveForm(m,!!s.minimum,act,load);box.append(form)}}
  load().catch(()=>{if(!open())return;listBox=form=null;box.hidden=false;box.replaceChildren(el('p','折扣資料暫時讀不到，請關閉後再開一次。','muted'))});return self}
 // minimum：這個視窗讀到的設定。欄位、確認文字和送出的資料都用同一份。
 function giveForm(m,minimum,act,done){const fold=el('details',null,'discount-give'),form=el('form');fold.append(el('summary','送折扣'),form);let id=crypto.randomUUID();
  const kind=el('select');kind.name='kind';for(const [v,t] of [['fixed','折固定金額'],['percent','打折']]){const o=el('option',t);o.value=v;kind.append(o)}
  const kindField=el('label',null,'member-edit-field');kindField.append(el('span','折扣方式'),kind);const value=input('折多少元（NT$）','value','number',{min:1,max:100000,step:1,required:true,inputMode:'numeric'});
  kind.onchange=()=>{const p=kind.value==='percent',i=value.querySelector('input');value.querySelector('span').textContent=p?'打幾折（95 折填 95，9 折填 90）':'折多少元（NT$）';i.min=p?10:1;i.max=p?99:100000;i.value=''};
  // 資料庫套用最低消費（discount-minimum.sql）後才有這一欄；沒套用就不顯示，免得填了沒用。
  const min=minimum?input('最低消費（NT$，不填：折 100 就是滿 101；打折沒有最低消費）','min_spend','number',{min:1,max:1000000,step:1,inputMode:'numeric'}):'';
  form.append(kindField,value,min,input('使用期限（台灣時間，可不填）','expires_at','datetime-local'),input('原因（只有後台看得到）','reason','text',{required:true,minLength:2,maxLength:200}),el('p','只能用一次，客人登入後結帳會自動套用。和全館折扣不會疊加，用折最多的那個。','muted'));
  const send=el('button','送出折扣');send.type='submit';form.append(send);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const v=Object.fromEntries(new FormData(form)),p={id,user_id:m.user_id,kind:v.kind,value:v.kind==='percent'?foldInput(v.value):amountInput(v.value),expires_at:until(v.expires_at),reason:String(v.reason).trim()};if(minimum)p.min_spend=minimumInput(p.kind,p.value,v.min_spend);
   if(p.reason.length<2)throw Error('請填寫原因。');
   if(!confirm(`確定送給「${m.line_name}」（${m.email}）：${discountText(p)}，${minimum?least(p.min_spend)+'，':''}${p.expires_at?'期限 '+taipeiShort(p.expires_at):'沒有期限'}，只能用一次？`))return;
   // 沒收到回應時 id 不換，再按一次也只會有一張。
   // 關掉視窗重開後再送同一張，也沿用上次的編號，直到清單上看得到它。
   const {id:_,...what}=p,key=JSON.stringify(what),last=unseen.get(m.user_id);if(last?.key===key)p.id=id=last.id;unseen.set(m.user_id,{id:p.id,key});
   if(!await act('issue',p))return;id=crypto.randomUUID();notify(`已送出折扣：${discountText(p)}。`);await done()})};
  return fold}
 // 設定頁：全館折扣。
 const site=el('section',null,'card site-discount-admin'),body=el('div'),open=el('button','讀取全館折扣設定');open.type='button';site.append(el('h3','全館折扣'),el('p','訪客和會員都適用，結帳時自動計算。海外付款不會自動折。','muted'),open,body);
 function renderSite(s){body.replaceChildren();const v=s.site||{},on=v.enabled===true,now=Date.now(),phase=!on?'目前關閉':s.active?'進行中':Date.parse(v.starts_at)>now?'已排定，還沒開始':'已結束';
  body.append(el('p',phase+(on?`：${foldText(v.percent)}，${taipeiShort(v.starts_at)} 到 ${taipeiShort(v.ends_at)}（台灣時間）${v.min_spend>1?'，'+least(v.min_spend):''}`:''),'site-discount-state '+(s.active?'is-on':'')));
  if(!s.owner){body.append(el('p','只有店主本人可以開關全館折扣。','muted'));return}
  const form=el('form'),stamp=iso=>iso?isoToTaipeiInput(iso).slice(0,16):'';
  form.append(input('打幾折（95 折填 95，9 折填 90）','fold','number',{min:10,max:99,step:1,required:true,value:v.percent?100-v.percent:'',inputMode:'numeric'}),input('開始時間（台灣時間）','starts_at','datetime-local',{required:true,value:stamp(v.starts_at)}),input('結束時間（台灣時間）','ends_at','datetime-local',{required:true,value:stamp(v.ends_at)}),
   s.minimum?input('最低消費（NT$，不填就是沒有）','min_spend','number',{min:1,max:1000000,step:1,value:v.min_spend>1?v.min_spend:'',inputMode:'numeric'}):'',input('顯示文字（可不填，最多 60 字）','text','text',{maxLength:60,value:v.text||''}),el('p','這句話只會顯示在中文頁面；其他語言會顯示固定的翻譯說明（折數和結束時間）。','muted'));
  const save=el('button',on?'儲存修改':'開啟全館折扣');save.type='submit';form.append(save);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const f=Object.fromEntries(new FormData(form)),p={version:s.version,enabled:true,percent:foldInput(f.fold),starts_at:until(f.starts_at),ends_at:until(f.ends_at),text:String(f.text).trim()};if(s.minimum)p.min_spend=minimumInput('percent',p.percent,f.min_spend);
   if(Date.parse(p.ends_at)<=Math.max(Date.parse(p.starts_at),Date.now()))throw Error('結束時間要晚於開始時間，也要晚於現在。');
   if(!confirm(`確定開啟全館 ${foldText(p.percent)}？\n${taipeiShort(p.starts_at)} 到 ${taipeiShort(p.ends_at)}（台灣時間）\n例如 NT$ 1,000 的訂單會變成 ${nt(Math.floor(1000*(100-p.percent)/100))}。${p.min_spend>1?`\n${least(p.min_spend)}才會折。`:''}`))return;
   renderSite(await call('save_site',p));notify('全館折扣已儲存。')})};
  body.append(form);
  if(on){const off=el('button','關閉全館折扣','alt');off.type='button';off.onclick=()=>{if(!confirm('確定關閉全館折扣？已成立的訂單金額不變。'))return;run(async()=>{renderSite(await call('save_site',{version:s.version,enabled:false}));notify('全館折扣已關閉。')})};body.append(off)}}
 open.onclick=()=>run(async()=>{const s=await rpc('admin_discounts','status').catch(e=>{if(missing(e))return false;throw e});if(s)renderSite(s);else{body.replaceChildren(el('p','折扣資料庫尚未套用。','muted'))}});
 return {site,memberSection,clear(){current?.dispose();unseen.clear();body.replaceChildren()}}}
