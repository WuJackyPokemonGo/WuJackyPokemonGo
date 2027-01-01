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
const CHANGED='這位客人的折扣清單有剛才沒看到的折扣，這次沒有送出。請先看清單；確定還要再送一張，再按一次「送出折扣」。';
export function discountError(e){const m=String(e?.message??'');if(/Discount list changed/.test(m))return Object.assign(Error(CHANGED),{changed:true});if(/Discount settings changed/.test(m))return Object.assign(Error('最低消費這個功能剛被停用，這次沒有送出也沒有儲存。請重新讀取折扣設定，再決定要不要送。'),{changed:true});if(/Only the owner/.test(m))return Error('只有店主本人可以送折扣或開關全館折扣。');if(/already used/.test(m))return Error('這張折扣已經用掉，不能收回。');if(/end time has passed/.test(m))return Error('使用期限已經過了，請重新選擇。');if(/Settings changed/.test(m))return Error('全館折扣剛才在別的畫面改過，請重新讀取再改。');if(/Check the minimum/.test(m))return Error('最低消費有誤：折固定金額時，要大於折扣金額。');if(/Check the discount/.test(m))return Error('折扣內容有誤，請檢查折數、時間和文字。');return e}
const input=(label,name,type,extra={})=>{const l=el('label',null,'member-edit-field'),i=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')i.type=type;i.name=name;Object.assign(i,extra);l.append(el('span',label),i);return l};
// 訂單詳情：原價、折扣、應付。
// credit：下單時用掉的購物餘額，排在折扣後面。
export function orderDiscountRows(d,credit=null){const used=credit?.used>0;if(!d&&!used)return null;const box=el('dl',null,'order-discount');for(const [k,v] of [['原價',nt(d?.original??credit.before)],...(d?[[(d.source==='personal'?'個人折扣':'全館折扣')+(d.kind==='percent'?`（${foldText(d.value)}）`:''),'−'+nt(d.amount)]]:[]),...(used?[['購物餘額','−'+nt(credit.used)]]:[]),['應付',nt(used?credit.payable:d.payable)]]){const r=el('div');r.append(el('dt',k),el('dd',v));box.append(r)}return box}
// 退款提醒。back 是伺服器算好的 credit_refund：這張單用了多少餘額、已歸還多少、多存轉成的餘額、客人還有多少可退現金。
// 沒有自動退款規則時（mode 是 manual）全部由店主操作，這裡只列出數字和步驟，避免少退或重複退。
export function refundWarning(d,received,credit=null,back=null){const used=back?back.used-back.restored:credit?.used??0,extra=credit?.given?Number(credit.extra):0;if(!d&&!(credit?.used>0)&&!extra)return null;
 return [d?`這張單有折扣：原價 ${nt(d.original)}，折 ${nt(d.amount)}。`:'',
  credit?.used>0?`這張單用了購物餘額 ${nt(credit.used)}${back?.restored?`，已歸還 ${nt(back.restored)}`:''}。${used>0?(back?.mode==='full'?'整筆退完並標成已退款時會自動歸還；只退部分時，':'退款不會自動歸還，')+`先記錄實際退款，再到會員頁用「退款歸還餘額」，最多 ${nt(used)}${back?.suggest_cash!=null||back?.suggest>0?`；照原本付款比例，這次建議退現金 ${nt(back.suggest_cash??0)}、還餘額 ${nt(back.suggest_balance??back.suggest??0)}`:''}。改了建議金額要再確認並寫原因。還過之後就不能撤回退款，除非先扣回。`:''}`:'',
  extra?`客人多存的 ${nt(extra)} 已轉成購物餘額，不在這張單的實收裡，退款不會自動收回。${back?.cash_pending?`這張單有 ${nt(back.cash_pending)} 正在退現金，請到會員頁確認或取消。`:back?.cashed_out?`這張單已記錄退現金 ${nt(back.cashed_out)}，不要再退一次。`:`客人要連這 ${nt(extra)} 一起退現金時，先到會員頁按「退現金（先預留）」並填這張訂單編號，按「開始退款」之後才退錢${back?`（這張單這次最多可退 ${nt(back.cash_left)}，是照這張單的紀錄和會員現金總額算的上限，不代表這筆錢還單獨留著）`:''}。`}`:'',
  `只退部分商品時，請照客人實際付的金額人工核對，不要照原價退；這張單的退款總額不能超過實收 ${nt(received)}。`].join('')}
// 已取消的訂單用過餘額：說明餘額現在在哪裡，以及準時入帳、還要出貨時該怎麼做（這張單不能恢復）。
export function cancelledCreditNote(s,back){if(s?.status!=='cancelled'||!(back?.used>0))return null;
 return back.auto_returned?`這張單沒收款就取消，用掉的購物餘額 ${nt(back.used)} 已自動歸還，不能恢復。客人其實準時付款、有貨要出：請客人重新下單，並告訴客人不用再付一次，用原本那筆付款對新訂單後出貨；不要用「更正」扣客人的餘額。`
 :`這張單登記過收款、作廢後才取消，購物餘額 ${nt(back.used)} 不會自動歸還${back.restored>0?`，已人工歸還 ${nt(back.restored)}`:''}。${back.restored<back.used?'要還給客人，請到會員頁用「退款歸還餘額」。':''}`}
// 送出後還沒在清單上看到的折扣：記在這個瀏覽器，重新整理、換分頁、重新登入後也核對得到。
// 只記編號、金額文字、時間和內容的雜湊，不記原因。存不進去（無痕模式、空間滿）時只記在這一頁，並標 here 讓畫面說清楚。
const UNSEEN='wj_discount_unseen:';
export function createUnseen(store=()=>globalThis.localStorage){const here=new Map(),name=(u,id)=>UNSEEN+u+':'+id;
 return {all(u){const found=new Map(here);try{const s=store();for(let i=0;i<s.length;i++){const k=s.key(i);if(k.startsWith(UNSEEN))found.set(k,JSON.parse(s.getItem(k)))}}catch{}
   return [...found].filter(([k,e])=>k.startsWith(name(u,''))&&e?.id).map(([,e])=>e).sort((a,b)=>a.at-b.at)},
  // 先試存一筆一樣大的，才知道送出後記不記得住。
  works(){try{const s=store(),k='wj_discount_test';s.setItem(k,'x'.repeat(400));s.removeItem(k);return true}catch{return false}},
  put(u,e){try{store().setItem(name(u,e.id),JSON.stringify(e))}catch{here.set(name(u,e.id),{...e,here:true})}},
  drop(u,id){here.delete(name(u,id));try{store().removeItem(name(u,id))}catch{}}}}
// 算不出雜湊就不送，也不能拿原文代替：原因會因此留在瀏覽器裡。
const CANT='這個瀏覽器缺少防止重複發券需要的功能，不能在這裡送折扣。請把瀏覽器更新到最新版，或改用電腦的 Chrome、Edge、Safari。這次沒有送出。';
export async function digest(text){try{return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('')}catch{throw Error(CANT)}}
// 資料庫明確拒絕（資料不合規定、沒有權限…）：一定沒有記到，不用再追。連線、逾時、伺服器中斷都不算。
const refused=e=>/^(22|23|42|P0|PT)[0-9A-Z]{3}$/.test(String(e?.code??''));
// 防重複要用到的功能。guard：資料庫會自己核對清單（discount-minimum.sql）；沒有的話一定要有分頁鎖（Web Locks）。
export const canIssue=(guard,env=globalThis)=>typeof env.crypto?.randomUUID==='function'&&!!env.crypto.subtle&&(guard||typeof env.navigator?.locks?.request==='function');
// 同一位客人一次只有一個分頁能送。瀏覽器不給用分頁鎖時：資料庫會核對就照送，不會核對就不送。
async function alone(user,guard,fn){const locks=globalThis.navigator?.locks;let entered=false;if(!locks?.request){if(!guard)throw Error(CANT);return fn()}
 try{return await locks.request('wj-discount:'+user,{ifAvailable:true},lock=>{entered=true;if(!lock)throw Error('另一個分頁正在送折扣給這位客人。請等它完成，看過折扣清單再決定要不要送。');return fn()})}
 catch(e){if(entered)throw e;if(!guard)throw Error(CANT);return fn()}}
export function initDiscounts({rpc,run,notify}){
 const call=(a,p)=>rpc('admin_discounts',a,p).catch(e=>{throw Object.assign(discountError(e),{refused:refused(e)})}),missing=e=>['PGRST202','42883'].includes(e?.code);let current=null;
 const unseen=createUnseen();
 // 客人頁面的折扣區塊。資料庫沒套用就不留任何文字。回傳 {box,dispose}：會員視窗關閉時要呼叫 dispose。
 // 每個視窗自己讀設定、自己用，不共用；舊視窗晚到的回應不能改到別的視窗。
 function memberSection(m){current?.dispose();const box=el('section',null,'member-discounts'),self={box,dispose,user:m.user_id,refresh:()=>load(true).catch(unread)};box.hidden=true;current=self;
  let sent=0,applied=0,waiting=0,shown=new Set(),listBox=null,form=null,formKey='';
  const open=()=>current===self&&box.isConnected&&box.closest('dialog')?.open!==false;
  function dispose(){if(current===self)current=null}
  // 視窗已經關了：不說成功或失敗，直接通知（有會員名稱，不能當成錯誤去比對關鍵字）。現在開著的是同一位客人就重讀清單。
  const left=()=>{notify(`剛才關掉了「${m.line_name}」的視窗，折扣的動作可能已經完成。請先看這位客人的折扣清單，不要直接重送。`,true);if(current?.user===m.user_id)current.refresh();return false};
  const act=async(action,p)=>{try{await call(action,p)}catch(e){if(action==='issue'&&e.refused)unseen.drop(m.user_id,p.id);if(open()&&e.changed)await load(true).catch(()=>{});if(open())throw e;return left()}return open()||left()};
  // 動作成功後重讀清單，讀完視窗還開著才說成功：成功的通知不會被帶進中途打開的別的視窗。
  const finish=async text=>{await load();if(open())notify(text);else left()};
  // 從來沒讀成功過、也沒有別的查詢在等，才說讀不到；已經有清單就留著，不讓較舊的失敗蓋掉。
  const unread=()=>{if(!open()||applied||waiting)return;box.hidden=false;box.replaceChildren(el('p','折扣資料暫時讀不到，請關閉後再開一次。','muted'))};
  // 店主按下送出那一刻看到的清單和表單。一定要在第一個 await 之前拿，之後的自動更新才不會被當成店主看過。
  const snapshot=()=>({ids:shown,form});
  // 送出前重讀一次，和按下送出時看到的比。多了沒看過的折扣（別的分頁送的、剛才沒收到回應的），先停下來讓店主看。回傳看過的編號。
  const check=async seen=>{if(!await load(true)){if(!open())return null;throw Error('折扣清單沒有讀到最新的，這次沒有送出。請再試一次。')}
   if([...shown].some(id=>!seen.ids.has(id)))throw Error(CHANGED);
   if(form!==seen.form)throw Error('折扣設定剛更新，這次沒有送出。請重新填寫。');return [...shown]};
  // keep：只更新清單，店主正在填的表單留著（設定有變才重做）。回傳畫面是不是已經是這次（或更新）的結果。
  async function load(keep=false){const n=++sent;let s,list;waiting++;
   try{s=await rpc('admin_discounts','status');if(!s)return false;list=await call('list',{user_id:m.user_id})}catch(e){if(!open()||missing(e))return false;if(n<applied)return true;throw e}finally{waiting--}
   if(!open())return false;if(n<applied)return true;applied=n;box.hidden=false;
   shown=new Set(list.map(d=>d.id));if(!listBox){listBox=el('div');box.replaceChildren(el('h3','折扣'),listBox)}listBox.replaceChildren();
   // 視窗有效、這一張也真的列在畫面上了，才不用再追。其他的列出來提醒。
   let unsure=0;for(const u of unseen.all(m.user_id)){if(shown.has(u.id)){unseen.drop(m.user_id,u.id);continue}
    unsure++;const row=el('div',null,'discount-row');row.dataset.state='unsure';row.append(el('span','不確定','status-pill tone-orange'),el('strong',u.text),el('small',`${taipeiShort(new Date(u.at).toISOString())} 送過，還不確定有沒有成功。${u.here?'這個瀏覽器存不了紀錄，重新整理後這則提醒會消失，也就防不了重複：請先等清單更新、確認沒有這一張再重送。':'要送同一張，請照原樣再填一次，不會變成兩張。'}`));
    if(s.owner){const b=el('button','不送了，移除提醒','alt');b.type='button';b.onclick=()=>{if(!confirm(`確定移除「${u.text}」的提醒？\n移除後再送同樣的內容，會算新的一張。`))return;unseen.drop(m.user_id,u.id);row.remove()};row.append(b)}listBox.append(row)}
   if(!list.length)listBox.append(el('p',unsure?'目前查無已確認的折扣。':'還沒送過折扣。','muted'));
   for(const d of list){const row=el('div',null,'discount-row'),[label,tone]=STATE[d.state]||[d.state,'gray'];row.dataset.state=d.state;
    row.append(el('span',label,'status-pill tone-'+tone),el('strong',discountText(d)),el('small',[d.min_spend>1?least(d.min_spend):'',d.expires_at?'期限 '+taipeiShort(d.expires_at):'沒有期限',d.order_code?'用在 '+d.order_code:'','原因：'+d.reason].filter(Boolean).join('・')));
    if(s.owner&&d.state==='unused'){const b=el('button','收回','alt');b.type='button';b.onclick=()=>{if(!confirm(`確定要收回「${discountText(d)}」？客人之後結帳就不能用。`))return;run(async()=>{if(await act('revoke',{id:d.id}))await finish('已收回折扣。')})};row.append(b)}
    listBox.append(row)}
   const key=`${!!s.owner}|${!!s.minimum}|${!!s.guard}`;if(keep&&form&&key===formKey)return true;
   form?.remove();form=null;formKey=key;if(s.owner){form=giveForm(m,!!s.minimum,!!s.guard,{act,check,finish,snapshot});box.append(form)}return true}
  load().catch(unread);return self}
 // minimum、guard：這個視窗讀到的設定。欄位、確認文字和送出的資料都用同一份。
 function giveForm(m,minimum,guard,{act,check,finish,snapshot}){const fold=el('details',null,'discount-give'),form=el('form');fold.append(el('summary','送折扣'),form);
  const kind=el('select');kind.name='kind';for(const [v,t] of [['fixed','折固定金額'],['percent','打折']]){const o=el('option',t);o.value=v;kind.append(o)}
  const kindField=el('label',null,'member-edit-field');kindField.append(el('span','折扣方式'),kind);const value=input('折多少元（NT$）','value','number',{min:1,max:100000,step:1,required:true,inputMode:'numeric'});
  kind.onchange=()=>{const p=kind.value==='percent',i=value.querySelector('input');value.querySelector('span').textContent=p?'打幾折（95 折填 95，9 折填 90）':'折多少元（NT$）';i.min=p?10:1;i.max=p?99:100000;i.value=''};
  // 資料庫套用最低消費（discount-minimum.sql）後才有這一欄；沒套用就不顯示，免得填了沒用。
  const min=minimum?input('最低消費（NT$，不填：折 100 就是滿 101；打折沒有最低消費）','min_spend','number',{min:1,max:1000000,step:1,inputMode:'numeric'}):'';
  form.append(kindField,value,min,input('使用期限（台灣時間，可不填）','expires_at','datetime-local'),input('原因（只有後台看得到）','reason','text',{required:true,minLength:2,maxLength:200}),el('p','只能用一次，客人登入後結帳會自動套用。和全館折扣不會疊加，用折最多的那個。','muted'));
  const send=el('button','送出折扣');send.type='submit';form.append(send);
  if(!canIssue(guard)){send.disabled=true;send.before(el('p',CANT.replace('這次沒有送出。',''),'muted warn cant-issue'));form.onsubmit=e=>e.preventDefault();return fold}
  form.onsubmit=e=>{e.preventDefault();const seen=snapshot();run(async()=>{const v=Object.fromEntries(new FormData(form)),p={user_id:m.user_id,kind:v.kind,value:v.kind==='percent'?foldInput(v.value):amountInput(v.value),expires_at:until(v.expires_at),reason:String(v.reason).trim()};if(minimum)p.min_spend=minimumInput(p.kind,p.value,v.min_spend);
   if(p.reason.length<2)throw Error('請填寫原因。');
   if(!confirm(`確定送給「${m.line_name}」（${m.email}）：${discountText(p)}，${minimum?least(p.min_spend)+'，':''}${p.expires_at?'期限 '+taipeiShort(p.expires_at):'沒有期限'}，只能用一次？${unseen.works()?'':'\n\n⚠ 這個瀏覽器存不了紀錄（無痕模式或空間已滿）。送出後如果沒有收到回應，重新整理就防不了重複：請先看清單，確認沒有這一張再重送。'}`))return;
   // 內容和還沒確認的那一張完全相同就沿用它的編號，資料庫只會記一次；已經列在清單上的不算，再送就是新的一張。
   const key=await digest(JSON.stringify([p.kind,p.value,p.min_spend??null,p.expires_at,p.reason]));
   await alone(m.user_id,guard,async()=>{const ids=await check(seen);if(!ids)return;
    const id=unseen.all(m.user_id).find(u=>u.key===key)?.id??crypto.randomUUID();unseen.put(m.user_id,{id,key,text:discountText(p),at:Date.now()});
    if(await act('issue',{id,...p,...(guard?{seen:ids}:{})}))await finish(`已送出折扣：${discountText(p)}。`)})})};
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
 return {site,memberSection,clear(){current?.dispose();body.replaceChildren()}}}
