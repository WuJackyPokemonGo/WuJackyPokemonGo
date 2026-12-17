// Owner tools for self checkout: settings, order list, order detail additions and members.
// Passwords are never stored or shown here except a temporary password, once, right after a reset.
import {p8591LineMessage,taipeiShort,p8591DigitsUnusual,ownerStatus,paymentWarnings,p8591Region,P8591_REGION_NAME,orderMethodName,OTHER_METHODS,isOverseas,overseasCurrency,parseReceived,SETTLE_NOTICE_MIN,SETTLE_KIND,settlementPill,overseasLineMessage} from './checkout-service.mjs';
import {memberSummary,sortMembers,memberCard,memberEditPayload,changeLines,MEMBER_FIELDS,SORTS,twd,memberError,MEMBER_FRESH_MS,withOwnerInfo,isCustomer,isMemberNoQuery,memberNoMatches,memberDisplayName,copyLine,CHANNELS,channelLabel,contactNote,prependNote,lineFriendName,LINE_TAG,withRoster,FILTERS,filterMembers,OWNER_SORTS,sortMembersOwner,isOrderCodeQuery,memberMatches,KIND_LABEL,ACTIVITY_TYPES,activityLine,groupByDay,taipeiDayRange,overviewTiles,OVERVIEW_FRESH_MS} from './member-roster.mjs';
const regionName=o=>P8591_REGION_NAME[p8591Region(o)][0];
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const field=(label,name,value,type='text',extra={})=>{const l=el('label',label),i=document.createElement('input');i.name=name;i.type=type;if(type==='checkbox')i.checked=value===true;else i.value=value??'';Object.assign(i,extra);l.append(i);return l};
const area=(label,name,value,max=2000)=>{const l=el('label',label),t=document.createElement('textarea');t.name=name;t.value=value??'';t.maxLength=max;t.rows=4;l.append(t);return l};
const METHODS=[['bank','轉帳／匯款',[['銀行名稱','bank_name'],['銀行代碼（3 碼）','bank_code'],['收款帳號','bank_account'],['戶名（選填，留空就不顯示給客人）','account_name']]],
 ['cardless','無卡存款（第一家銀行）',[['銀行名稱（客人按鈕會顯示簡稱，例如 中國信託→中信）','bank_name'],['銀行代碼（3 碼）','bank_code'],['帳號','bank_account'],['戶名（選填，留空就不顯示給客人）','account_name']]],
 ['cardless2','無卡存款（第二家銀行，選填；填好後客人會看到兩顆按鈕）',[['銀行名稱（例如 國泰世華→國泰）','bank_name'],['銀行代碼（3 碼）','bank_code'],['帳號','bank_account'],['戶名（選填，留空就不顯示給客人）','account_name']]],
 ['p8591','8591（台灣區／香港區）',[['開放 8591（客人填會員編號；你 12 小時內開專屬賣場，開立後保留 24 小時）','enabled','checkbox'],['8591 手續費比例（%，由買家負擔；只影響之後的新訂單）','fee_percent','number'],['8591 最低手續費（NT$，預設 6）','min_fee','number']]],
 ['linepay','LINE Pay',[['收款 LINE ID（英數字、. _ -）','linepay_id'],['收款人名稱（客人會看到「名稱：…」）','linepay_name']]],
 ['overseas','海外付款（港幣／人民幣／令吉／美元）',[['開放海外付款直接送單（送單後保留庫存；你 12 小時內用 LINE 聯繫報價並按「已聯繫」，之後保留 24 小時，逾時自動取消；沒開＝客人要先聯繫）','enabled','checkbox']]]];
const METHOD_NAME={...Object.fromEntries(METHODS.map(m=>[m[0],m[1]])),cardless2:'無卡存款（第二家）',...Object.fromEntries(OTHER_METHODS.map(([v,zh])=>[v,`${overseasCurrency(v)[0]} ${zh}`]))};
// 已收款的自助單要能退款：退款必須先改成「退款處理中」，所以付款後保留這顆按鈕（放在進階裡）。
export const REFUND_LABEL='退款（改為退款處理中）',REFUNDED_LABEL='標記為已退款';
export const refundLabel=o=>o?.status==='refund_pending'?REFUNDED_LABEL:REFUND_LABEL;
export const refundable=o=>!!o&&!['pending_review','awaiting_payment','cancelled','refunded'].includes(o.status);
const STATES=[['reported','付款待確認'],['to_deliver','已付款・待交付'],['awaiting_store','待開賣場'],['awaiting_contact','待聯繫報價'],['contacted','已聯繫・待付款'],['awaiting','待付款'],['store_open','已開賣場'],['completed','已完成'],['closed','已取消／退款'],['auto_cancelled','逾時自動取消'],['all','全部自助訂單']];
const STATE_NAME=Object.fromEntries(STATES);
export function taipei(iso){if(!iso)return '';const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}（台灣時間）`}
// Which settings still block opening checkout, for the owner's checklist.
export function launchChecklist(c){
 const m=c.payment_methods||{},ok=(...v)=>v.every(x=>String(x??'').trim()),code=v=>/^[0-9]{3}$/.test(v||''),acct=v=>/^[0-9]{5,20}$/.test(v||'');
 const methods={bank:ok(m.bank?.bank_name)&&code(m.bank?.bank_code)&&acct(m.bank?.bank_account),cardless:ok(m.cardless?.bank_name)&&code(m.cardless?.bank_code)&&acct(m.cardless?.bank_account),cardless2:ok(m.cardless2?.bank_name)&&code(m.cardless2?.bank_code)&&acct(m.cardless2?.bank_account),p8591:m.p8591?.enabled===true&&Number.isFinite(m.p8591?.fee_percent)&&m.p8591.fee_percent>=0&&m.p8591.fee_percent<30&&Number.isInteger(m.p8591?.min_fee)&&m.p8591.min_fee>=0&&m.p8591.min_fee<=1000,linepay:/^[A-Za-z0-9._-]{1,50}$/.test(m.linepay?.linepay_id||'')&&String(m.linepay?.linepay_name??'').trim().length>=1&&String(m.linepay?.linepay_name??'').trim().length<=50,overseas:m.overseas?.enabled===true};
 const items=[[Object.values(methods).some(Boolean),'至少一種付款方式資料完整（'+METHODS.map(([k,n])=>n+(methods[k]?' ✓':' ✗')).join('、')+'）'],[String(c.turnstile_site_key||'').length>=10,'Turnstile 公開 Site Key'],[ok(c.terms_version,c.terms_zh,c.terms_en),'條款中英文與版本']];
 return {methods,items,ready:items.every(i=>i[0])};
}
export function initCheckoutAdminUI({client,run,notify,openOrder}){
 let epoch=0,configVersion=null,state='reported',query='';
 async function rpc(fn,action,payload={}){const {data,error}=await client.rpc(fn,{p_action:action,p_payload:payload});if(error)throw error;return data}
 const missing=e=>['PGRST202','42883'].includes(e?.code);
 // ---------- settings ----------
 const settings=el('section',null,'card');settings.append(el('h3','自助下單設定'),el('p','付款資料只在這裡填寫，不會寫進程式。客人回報付款不會自動記為收款。','muted'));
 const openSettings=el('button','讀取自助下單設定');openSettings.type='button';const settingsBody=el('div');settings.append(openSettings,settingsBody);
 document.getElementById('settingsWorkspace')?.append(settings);
 function renderSettings(data){
  configVersion=data.version;const c=data.config;settingsBody.replaceChildren();const form=el('form');
  const switches=el('fieldset');switches.append(el('legend','開關'));for(const [label,key] of [['開放自助下單','enabled'],['允許訪客（不登入）下單','allow_guest_checkout'],['允許客人自行取消未付款訂單','allow_buyer_cancel_unpaid'],['自助下單 Discord 通知','discord_notify']])switches.append(field(label,key,c[key],'checkbox'));form.append(switches);
  for(const [key,name,fields] of METHODS){const fs=el('fieldset');fs.dataset.method=key;fs.append(el('legend',name));for(const [label,k,kind] of fields)fs.append(kind==='checkbox'?field(label,k,c.payment_methods?.[key]?.[k],'checkbox'):kind==='number'?field(label,k,c.payment_methods?.[key]?.[k]??6,'number',k==='min_fee'?{min:0,max:1000,step:1}:{min:0,max:29.99,step:0.01}):field(label,k,c.payment_methods?.[key]?.[k]));form.append(fs)}
  const nums=el('fieldset');nums.append(el('legend','保留與上限'));for(const [label,key,min,max] of [['付款期限分鐘（10–1440）','hold_minutes',10,1440],['期限後仍可回報分鐘（0–1440，期間庫存保留；過了沒回報才取消）','report_grace_minutes',0,1440],['回報後預計核對小時（1–72，只顯示給客人；已回報的訂單保留到你核對完）','report_hold_hours',1,72],['每單最多件數（1–99）','max_units',1,99],['每位客人同時未付款訂單上限（1–20）','max_unpaid_per_buyer',1,20]])nums.append(field(label,key,c[key]??0,'number',{min,max,step:1}));form.append(nums);
  const terms=el('fieldset');terms.append(el('legend','條款'),field('條款版本（修改內容時請一併改版本）','terms_version',c.terms_version),area('中文條款（一行一點）','terms_zh',c.terms_zh,4000),area('英文條款（一行一點）','terms_en',c.terms_en,8000));form.append(terms);
  form.append(field('Turnstile 公開 Site Key','turnstile_site_key',c.turnstile_site_key));
  const check=el('div',null,'notice');form.append(check);
  const read=()=>{const v=Object.fromEntries(new FormData(form));const out={...c,terms_version:v.terms_version,terms_zh:v.terms_zh,terms_en:v.terms_en,turnstile_site_key:v.turnstile_site_key,payment_methods:{}};
   for(const k of ['enabled','allow_guest_checkout','allow_buyer_cancel_unpaid','discord_notify'])out[k]=switches.querySelector(`[name=${k}]`).checked;for(const k of ['hold_minutes','report_grace_minutes','report_hold_hours','max_units','max_unpaid_per_buyer'])out[k]=Number(v[k]);
   for(const [key,,fields] of METHODS){out.payment_methods[key]={};for(const [,k,kind] of fields){const input=form.querySelector(`fieldset[data-method=${key}] [name=${k}]`);out.payment_methods[key][k]=kind==='checkbox'?input.checked:kind==='number'?Number(input.value):String(input.value).trim()}}return out};
  const refreshCheck=()=>{const r=launchChecklist(read());check.replaceChildren(el('strong',r.ready?'開啟前檢查：可以開啟':'開啟前檢查：還不能開啟'));const ul=el('ul');for(const [ok,text] of r.items)ul.append(el('li',(ok?'✓ ':'✗ ')+text));ul.append(el('li','另需在伺服器端設定（此處無法檢查）：Turnstile Secret、允許來源、Discord webhook（Vault），以及 Auth 的 CAPTCHA 與關閉 Email 確認信。'));check.append(ul);const main=switches.querySelector('[name=enabled]');main.disabled=!r.ready&&!main.checked};
  form.oninput=refreshCheck;refreshCheck();
  const save=el('button','儲存已核對設定');form.append(save);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const version=epoch;const saved=await rpc('admin_checkout','save_settings',{config:read(),version:configVersion});if(version!==epoch)return;renderSettings(saved);notify('自助下單設定已儲存。')})};
  settingsBody.append(form);
 }
 openSettings.onclick=()=>run(async()=>{const version=epoch;try{const data=await rpc('admin_checkout','settings');if(version===epoch)renderSettings(data)}catch(e){if(missing(e)){settingsBody.replaceChildren(el('p','自助下單資料庫尚未套用（等你同意後才會設定）。','muted'));return}throw e}});
 // ---------- order list ----------
 const panel=el('section',null,'card checkout-panel');panel.append(el('h3','自助下單訂單'),el('p','付款回報只是客人回報；請核對截圖與實際入帳後，在訂單詳情「登錄實際收款」。','muted'));
 const tabs=el('div',null,'actions'),search=document.createElement('input');search.type='search';search.placeholder='WJ 編號、LINE 名稱、LINE ID、Email 或 8591 編號';search.setAttribute('aria-label','搜尋自助訂單');
 const load=el('button','讀取自助訂單');load.type='button';const list=el('div');panel.append(load,tabs,search,list);
 document.getElementById('ordersWorkspace')?.append(panel);
 async function loadList(){const version=epoch;let data;try{data=await rpc('admin_checkout','list',{state,q:query})}catch(e){if(missing(e)){list.replaceChildren(el('p','自助下單資料庫尚未套用。','muted'));return}throw e}if(version!==epoch)return;
  tabs.replaceChildren();for(const [k,label] of STATES){const b=el('button',`${label}（${data.counts[k]??0}）`,k===state?'':'alt');b.type='button';if((k==='reported'||k==='awaiting_store'||k==='awaiting_contact'||k==='to_deliver')&&data.counts[k]>0)b.classList.add('attention');b.onclick=()=>run(async()=>{state=k;await loadList()});tabs.append(b)}
  list.replaceChildren();if(!data.orders.length)list.append(el('p','沒有符合的訂單。','muted'));
  for(const o of data.orders){const row=el('div',null,'checkout-row');const st=ownerStatus(o);row.append(el('span',st.label,'status-pill tone-'+st.tone),...(paymentWarnings(o.checks).length?[el('span','⚠ 付款待核對','status-pill tone-red')]:[]),...(settlementPill(o.settlement)?[el('span',settlementPill(o.settlement),'status-pill tone-orange settle-pill')]:[]),el('strong',o.code),el('span',`NT$ ${o.total}・${METHOD_NAME[o.payment_method]||o.payment_method}・${o.contact?.line_name||''}`+(o.p8591?.member?`・8591 No. ${o.p8591.member}${p8591DigitsUnusual(o.p8591.member)?'（位數異常）':''}・8591 應付 NT$ ${o.p8591.payable}`:'')),el('small',taipei(o.created_at)+'・'+storeState(o)));const b=el('button','開啟訂單','alt');b.type='button';b.onclick=()=>run(()=>openOrder(o.id));row.append(b);list.append(row)}
 }
 load.onclick=()=>run(loadList);search.onchange=()=>run(async()=>{query=search.value.trim();await loadList()});
 function storeState(o){
  if(o.state==='awaiting_store')return `待開 8591 ${regionName(o)}賣場`+(o.p8591?.due_at&&new Date(o.p8591.due_at)<Date.now()?'（已超過 12 小時，請盡快開立）':`（請於 ${taipeiShort(o.p8591.due_at)} 前開立）`);
  if(o.state==='store_open')return `已開 8591 ${regionName(o)}賣場（保留至 ${taipeiShort(o.p8591.store_until)}）`;
  if(o.state==='awaiting_contact')return `待聯繫報價（${overseasCurrency(o.payment_method)[0]}）`+(o.overseas?.due_at&&new Date(o.overseas.due_at)<Date.now()?'（已超過 12 小時，請盡快聯繫）':`（請於 ${taipeiShort(o.overseas.due_at)} 前聯繫）`);
  if(o.state==='contacted')return `已聯繫・待付款（保留至 ${taipeiShort(o.hold_until)}）`;
  return STATE_NAME[o.state]&&o.state!=='all'?STATE_NAME[o.state]:o.status;
 }
 // LINE message for the buyer after the 8591 listing is opened; the owner copies and sends it.
 function showLineMessage(code,until,amounts,region='tw'){const d=el('dialog',null,'temp-password line-message');d.append(el('h3',`已開 8591 ${P8591_REGION_NAME[region==='hk'?'hk':'tw'][0]}專屬賣場：傳 LINE 給客人`),el('p',`8591 開立金額：NT$ ${amounts.payable}（商品小計 NT$ ${amounts.subtotal}＋8591 手續費 NT$ ${amounts.fee}）`,'line-amount'));
  const msg=p8591LineMessage(code,until,amounts,region);for(const [label,text] of [['中文',msg[0]],['English',msg[1]]]){const t=el('p',text,'line-text');const b=el('button',`複製${label}訊息`);b.type='button';b.onclick=async()=>{try{await navigator.clipboard.writeText(text);b.textContent='已複製 ✓'}catch{b.textContent='請長按文字手動複製'}};d.append(el('h4',label),t,b)}
  const close=el('button','關閉','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};d.append(close);document.body.append(d);d.showModal()}
 // 海外單報價訊息：填外幣金額，訊息即時更新，再複製中文或英文傳給客人（Jacky 12/07）。
 function showQuoteMessage(code,method,until){const d=el('dialog',null,'temp-password line-message'),[cur]=overseasCurrency(method),amount=document.createElement('input');amount.inputMode='decimal';amount.placeholder='例如 95';amount.setAttribute('aria-label',`應付金額（${cur}）`);
  const label=el('label',`應付金額（${cur}，填了會帶進訊息）`);label.append(amount);d.append(el('h3','已聯繫：傳 LINE 報價給客人'),label);
  const texts=[];for(const label of ['中文','English']){const t=el('p','','line-text');const b=el('button',`複製${label}訊息`);b.type='button';b.onclick=async()=>{try{await navigator.clipboard.writeText(t.textContent);b.textContent='已複製 ✓'}catch{b.textContent='請長按文字手動複製'}};texts.push(t);d.append(el('h4',label),t,b)}
  const fill=()=>{const msg=overseasLineMessage(code,method,until,amount.value);texts[0].textContent=msg[0];texts[1].textContent=msg[1]};amount.oninput=fill;fill();
  const close=el('button','關閉','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};d.append(close);document.body.append(d);d.showModal()}
 // ---------- members ----------
 // 會員名單（Jacky 12/10：只經營站內會員，手機上要精簡）：一位會員一張小卡（名字＋金額、一句話），整張點開會員頁。
 // 會員頁放聯絡資料、訂單、重設臨時密碼、停權；舊的「依訂單名稱統計」與 Threads CRM 收進「更多」。
 const members=el('section',null,'members-panel');
 const mtools=el('div',null,'member-tools');const msearch=document.createElement('input');msearch.type='search';msearch.placeholder='搜尋名字、Email、LINE ID';msearch.id='memberSearch';msearch.setAttribute('aria-label','搜尋會員');
 const msort=document.createElement('select');msort.setAttribute('aria-label','排序');for(const [k,v] of Object.entries(SORTS))msort.append(new Option(v,k));
 const mfilter=document.createElement('select');mfilter.setAttribute('aria-label','篩選');mfilter.hidden=true;for(const [k,v] of Object.entries(FILTERS))mfilter.append(new Option(v,k));
 const mload=el('button','重新整理','alt');mload.type='button';mtools.append(msearch,msort,mfilter,mload);
 const msummary=el('p',null,'muted member-summary'),mlist=el('div',null,'member-cards'),madmins=el('div',null,'muted member-admins');members.append(mtools,msummary,mlist,madmins);
 const customersWs=document.getElementById('customersWorkspace');(customersWs?.querySelector('.bar')??customersWs?.firstChild)?.after(members);
 // 點進「客人名單」就自動讀取（Jacky 12/06）。
 // 會員中心 P0（12/17）：原本用 run(loadMembers)，但切換分頁本身就在 run 裡，這時 run 是鎖住的，
 // 自動讀取被擋掉（只跳「上一個動作還在處理中」），要再按「重新整理」才有資料。
 // 改成不經過 run：自己處理讀取中／失敗重試，同一時間只送一次，10 秒內重複切換不重讀。
 const mstatus=el('p',null,'muted member-status');mstatus.setAttribute('role','status');mstatus.setAttribute('aria-live','polite');members.insertBefore(mstatus,msummary);
 let memberLoading=null,memberLoadedAt=0;
 const clock=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(t);
 function autoMembers({force=false}={}){
  if(memberLoading)return memberLoading;
  if(!force&&memberLoadedAt&&Date.now()-memberLoadedAt<MEMBER_FRESH_MS)return Promise.resolve();
  const version=epoch;mstatus.className='muted member-status is-loading';mstatus.replaceChildren(el('span','讀取會員中…'));mload.disabled=true;
  memberLoading=loadMembers().then(()=>{if(version!==epoch)return;memberLoadedAt=Date.now();mstatus.className='muted member-status';mstatus.replaceChildren(el('span','最後更新 '+clock(memberLoadedAt)+'（台北）'))},
   error=>{if(version!==epoch)return;mstatus.className='member-status is-error';const retry=el('button','重試','alt');retry.type='button';retry.onclick=()=>autoMembers({force:true});
    mstatus.replaceChildren(el('span','會員讀取失敗：'+memberError(error)+' '),retry)})
   .finally(()=>{memberLoading=null;mload.disabled=false});
  return memberLoading}
 if(customersWs)new MutationObserver(()=>{if(!customersWs.hidden)autoMembers()}).observe(customersWs,{attributes:true,attributeFilter:['hidden']});
 let memberRows=[];
 // 會員中心 P1：null＝還不知道；true＝Jacky 本人；false＝不是（或資料庫尚未套用），之後不再問。
 let owner=null,ownerCodes=new Map();
 async function ownerNumbers(){if(owner===false)return null;
  try{const r=await rpc('owner_members','numbers');owner=true;ownerCodes=new Map((r?.rows??[]).filter(x=>x.code).map(x=>[x.user_id,x.code]));return r?.rows??[]}
  catch(e){if(missing(e)||e?.code==='42501'||/insufficient_privilege|permission denied/i.test(e?.message||'')){owner=false;ownerCodes=new Map();return null}throw e}}
 function copyButton(label,text){const b=el('button',label,'alt');b.type='button';b.onclick=async()=>{try{await navigator.clipboard.writeText(text);b.textContent='已複製 ✓'}catch{b.textContent='請手動複製：'+text}};return b}
 // 內部帳號（管理員、測試帳號）：只有 Jacky 本人看得到；展開才讀。不計入會員人數與統計。
 function internalPanel(){const box=el('details',null,'member-internal');box.append(el('summary','內部帳號（管理員、測試帳號，不計入會員統計）'));const body=el('div');box.append(body);
  box.addEventListener('toggle',()=>{if(box.open)run(async()=>{body.replaceChildren(el('p','讀取中…','muted'));const r=await rpc('owner_members','internal');body.replaceChildren();
   body.append(el('h4',`管理員 ${r.admins.length} 位`));for(const a of r.admins)body.append(el('p',`${a.code?a.code+'　':''}${a.email||a.user_id}${a.is_owner?'（Jacky 本人）':''}${a.has_permission===false?'（目前沒有管理權限，分類仍是管理員）':''}`,'member-internal-row'));
   body.append(el('h4',`測試帳號 ${r.tests.length} 位`));for(const t of r.tests){const row=el('p',`${t.code?t.code+'　':''}${t.email||t.email_at_mark}${t.note?'・'+t.note:''}`,'member-internal-row');const un=el('button','改回正式客戶','alt');un.type='button';un.onclick=()=>{if(!confirm(`確定把 ${t.email||t.email_at_mark} 改回正式客戶？會改發新的 M 號（原本的 T 號作廢、不重用）。`))return;run(async()=>{await rpc('owner_members','unmark_test',{user_id:t.user_id});notify('已改回正式客戶。');box.open=false;await loadMembers()})};row.append(' ',un);body.append(row)}
   if(r.paid_orders.length){body.append(el('h4',`內部帳號的已收款訂單 ${r.paid_orders.length} 筆（請確認是否為真實收款；系統不會自動排除營收）`));for(const o of r.paid_orders)body.append(el('p',`${o.code||String(o.order_id).slice(0,8)}｜${o.kind==='admin'?'管理員':'測試'}｜${twd(o.amount)}｜${taipeiShort(o.created_at)}`,'member-internal-row'))}
   const f=el('form',null,'member-mark-test');f.append(el('h4','標記測試帳號'),el('p','要同時填完整 UID 和完整 Email（在 Supabase「Authentication → Users」複製），兩個對得上才會標記；不會用「含 test」自動判斷。','muted'),field('UID','user_id',''),field('完整 Email','email','','email'),field('備註（選填）','note',''));
   const go=el('button','標記為測試帳號');go.type='submit';f.append(go);f.onsubmit=e=>{e.preventDefault();run(async()=>{await rpc('owner_members','mark_test',{user_id:f.user_id.value.trim(),email:f.email.value.trim(),note:f.note.value.trim()});notify('已標記為測試帳號，改發 T 號；原本的 M 號作廢、不重用。');box.open=false;await loadMembers()})};body.append(f)})});
  return box}
 let orderUser=null,ownerToolsReady=false;
 // Jacky 本人才出現的篩選與排序（P2）。
 function ownerTools(hasRoster){ownerToolsReady=true;if(!hasRoster)return;mfilter.hidden=false;for(const [k,v] of Object.entries(OWNER_SORTS))msort.append(new Option(v,k));msearch.placeholder='搜尋名字、Email、LINE、M 編號、訂單編號'}
 // 會員中心 P3（12/17）：Jacky 本人才看得到的分頁：客戶總覽｜客戶名單｜最近動態｜內部帳號。
 // 預設停在客戶名單；總覽、動態點了才讀（總覽 60 秒內不重讀），不經過 run，避免 P0 那種被鎖住讀不到的問題。
 const msub=el('nav',null,'member-subnav');msub.setAttribute('aria-label','會員中心分頁');msub.hidden=true;
 const mviews={list:el('div',null,'member-view'),overview:el('div',null,'member-view'),activity:el('div',null,'member-view'),internal:el('div',null,'member-view')};
 mviews.list.append(...members.childNodes);
 const subBtns={};for(const [k,label] of [['overview','客戶總覽'],['list','客戶名單'],['activity','最近動態'],['internal','內部帳號']]){const b=el('button',label,'alt');b.type='button';b.dataset.sub=k;b.onclick=()=>showSub(k);subBtns[k]=b;msub.append(b)}
 members.append(msub,...Object.values(mviews));
 let overviewAt=0,overviewLoading=null,actCursor=null,actLoading=false;
 const smallBtn=(label,fn)=>{const b=el('button',label,'alt');b.type='button';b.onclick=fn;return b};
 const loadFail=(box,e,what,retry)=>{box.className='member-status is-error';box.replaceChildren(el('span',missing(e)?`資料庫尚未套用${what}（member-overview.sql），套用前這一頁沒有資料。`:`${what}讀取失敗：${memberError(e)}`),smallBtn('重試',retry))};
 function showSub(k){for(const [n,v] of Object.entries(mviews))v.hidden=n!==k;for(const [n,b] of Object.entries(subBtns))b.setAttribute('aria-pressed',String(n===k));
  if(k==='overview')loadOverview();if(k==='activity'&&!actList.childNodes.length&&!actLoading)loadActivity(true);
  if(k==='internal'&&!mviews.internal.childNodes.length){const p=internalPanel();mviews.internal.append(p);p.open=true}}
 const ovStatus=el('p',null,'muted member-status'),ovGrid=el('div',null,'overview-grid');ovStatus.setAttribute('role','status');
 mviews.overview.append(ovStatus,ovGrid,el('p','只算正式客戶（不含管理員、測試帳號），以台北時間計。活躍＝登入、建立訂單或回報付款；登入只記得每人最近一次。營收＝已收款訂單（含處理中、已完成）扣掉退款，與會員卡金額同一算法。回購率＝回購客戶 ÷ 已消費客戶。','muted overview-note'));
 function loadOverview(force=false){if(overviewLoading)return overviewLoading;if(!force&&Date.now()-overviewAt<OVERVIEW_FRESH_MS)return null;const v=epoch;
  ovStatus.className='muted member-status is-loading';ovStatus.replaceChildren(el('span','讀取總覽中…'));
  overviewLoading=rpc('owner_overview','summary').then(s=>{if(v!==epoch)return;overviewAt=Date.now();
    ovGrid.replaceChildren(...overviewTiles(s).map(t=>{const d=el('div',null,'overview-tile');d.append(el('span',t.label,'overview-label'),el('strong',t.value,'overview-value'));return d}));
    ovStatus.className='muted member-status';ovStatus.replaceChildren(el('span','最後更新 '+clock(overviewAt)+'（台北） '),smallBtn('重新整理',()=>loadOverview(true)))},
   e=>{if(v===epoch)loadFail(ovStatus,e,'客戶總覽',()=>loadOverview(true))}).finally(()=>{overviewLoading=null});return overviewLoading}
 const af=el('div',null,'member-tools activity-filters');
 const aWho=document.createElement('select');aWho.setAttribute('aria-label','客戶');aWho.append(new Option('全部客戶',''));
 const aDay=document.createElement('input');aDay.type='date';aDay.setAttribute('aria-label','日期（台北）');
 const aType=document.createElement('select');aType.setAttribute('aria-label','類型');aType.append(new Option('全部類型',''));for(const [k,v] of ACTIVITY_TYPES)aType.append(new Option(v,k));
 const aInternal=field('含內部帳號','include_internal',false,'checkbox');aInternal.className='activity-internal';
 af.append(aWho,aDay,aType,aInternal);
 const actStatus=el('p',null,'muted member-status'),actList=el('div',null,'activity-list'),actMore=smallBtn('載入更多',()=>loadActivity(false));actStatus.setAttribute('role','status');actMore.hidden=true;actMore.classList.add('activity-more');
 mviews.activity.append(af,actStatus,actList,actMore,el('p','登入只記得每位客人最近一次；資料庫沒有紀錄的事件不會補造。點一筆可開會員頁。','muted overview-note'));
 function fillWho(){const cur=aWho.value;aWho.replaceChildren(new Option('全部客戶',''));for(const m of memberRows.filter(isCustomer))aWho.append(new Option(`${m.member_code?m.member_code+'　':''}${memberDisplayName(m)}`,m.user_id));aWho.value=cur}
 function loadActivity(reset){if(actLoading)return;actLoading=true;const v=epoch;if(reset){actCursor=null;actList.replaceChildren();actMore.hidden=true}
  const p={};if(aWho.value)p.user_id=aWho.value;if(aType.value)p.types=[aType.value];const range=taipeiDayRange(aDay.value);if(range)Object.assign(p,range);if(aInternal.querySelector('input').checked)p.include_internal=true;if(actCursor)p.cursor=actCursor;
  actStatus.className='muted member-status is-loading';actStatus.replaceChildren(el('span','讀取動態中…'));actMore.disabled=true;
  rpc('owner_overview','activity',p).then(res=>{if(v!==epoch)return;renderActivity(res?.rows??[]);actCursor=res?.next_cursor??null;actMore.hidden=!actCursor;actStatus.className='muted member-status';
    actStatus.replaceChildren(el('span',actList.querySelector('.activity-row')?'最後更新 '+clock(Date.now())+'（台北）':'這個條件下沒有動態。'))},
   e=>{if(v===epoch)loadFail(actStatus,e,'最近動態',()=>loadActivity(true))}).finally(()=>{actLoading=false;actMore.disabled=false})}
 function renderActivity(rows){for(const g of groupByDay(rows)){let sec=actList.lastElementChild;if(sec?.dataset.day!==g.day){sec=el('section',null,'activity-day');sec.dataset.day=g.day;sec.append(el('h4',g.day));actList.append(sec)}
  for(const r of g.rows){const row=el('p',activityLine(r),'activity-row');row.dataset.type=r.type;const m=memberRows.find(x=>x.user_id===r.user_id);
   if(m){row.tabIndex=0;row.setAttribute('role','button');row.onclick=()=>openMember(m);row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openMember(m)}}}sec.append(row)}}}
 for(const c of [aWho,aDay,aType,aInternal])c.addEventListener('change',()=>loadActivity(true));
 function resetSubs(){overviewAt=0;actCursor=null;ovGrid.replaceChildren();ovStatus.replaceChildren();actList.replaceChildren();actStatus.replaceChildren();actMore.hidden=true;mviews.internal.replaceChildren();aWho.replaceChildren(new Option('全部客戶',''));msub.hidden=true;showSub('list')}
 showSub('list');
 // 會員頁的聯絡管道與 LINE 對應（P2）：只有 Jacky 本人；人工核對要自己勾，不會依同名或相似 Email 自動認定。
 function contactSection(m,d){const box=el('section',null,'member-contact');box.append(el('h3','聯絡管道與 LINE 對應（只有你看得到）'));
  const f=el('form',null,'member-contact-form');const sel=document.createElement('select');sel.name='primary_channel';for(const [k,label] of CHANNELS)sel.append(new Option(label,k));sel.value=m.primary_channel||'unconfirmed';
  const lab=el('label','主要聯絡管道');lab.append(sel);
  const orig=field('LINE 原始顯示名稱（客人在 LINE 的名字，方便搜尋）','line_original_name',m.line_original_name??'','text',{maxLength:100});
  const cust=field('LINE 自訂名稱（你在官方 LINE 設定的名稱）','line_custom_name',m.line_custom_name??'','text',{maxLength:100,placeholder:lineFriendName(m.member_code,m)||'例如 M000001｜小明'});
  const ver=field('我已人工核對這位會員就是這個聯絡對象','verified',m.verify_status==='manual_verified','checkbox');
  f.append(lab,orig,cust,ver,el('p',`正式 LINE 帳號綁定：${m.line_bound?'已綁定':'未綁定'}（本輪不串接 LINE，不會改 LINE 名稱、不會發訊息）。${isCustomer(m)?`官方 LINE 標籤只用一個：「${LINE_TAG}」，請手動加。`:'內部帳號不加 LINE 標籤。'}${m.verified_at?'最後核對：'+taipeiShort(m.verified_at):''}`,'muted'));
  const save=el('button','儲存聯絡管道');save.type='submit';f.append(save);
  f.onsubmit=e=>{e.preventDefault();run(async()=>{const payload={user_id:m.user_id,primary_channel:sel.value,line_original_name:f.line_original_name.value,line_custom_name:f.line_custom_name.value};if(f.verified.checked!==(m.verify_status==='manual_verified'))payload.verified=f.verified.checked;
   await rpc('owner_roster','save_contact',payload);notify('聯絡管道已儲存。');d.close();d.remove();await loadMembers();const fresh=memberRows.find(x=>x.user_id===m.user_id);if(fresh)openMember(fresh)})};
  // 客戶備註格式：產生文字給你看、可複製；「加到備註最前面」不覆蓋原本內容。
  // 第九階段：備註寫客人的 LINE 原始名稱（例：LINE：小明），不含編號；好友自訂名稱才是「M000001｜小明」。
  const handle=()=>sel.value==='official_line'?(f.line_original_name.value.trim()||String(m.line_name??'').trim()||f.line_custom_name.value.trim().replace(/^[ATM]\d{6,}｜/,'')):sel.value==='email'?m.email:sel.value==='facebook'?(m.fb_name||''):'';
  const preview=el('pre',null,'member-note-preview');const refresh=()=>{const t=contactNote(sel.value,handle());preview.textContent=t??'（選擇聯絡管道並填名稱後會產生備註文字）';addBtn.disabled=!t;copyNote.disabled=!t};
  const copyNote=el('button','複製備註文字','alt');copyNote.type='button';copyNote.onclick=async()=>{try{await navigator.clipboard.writeText(preview.textContent);copyNote.textContent='已複製 ✓'}catch{copyNote.textContent='請手動複製'}};
  const addBtn=el('button','加到備註最前面（不覆蓋）','alt');addBtn.type='button';
  addBtn.onclick=()=>run(async()=>{const t=contactNote(sel.value,handle());const note=prependNote(m.admin_note,t);if(note===String(m.admin_note??'')){notify('備註裡已經有這段，沒有重複加。');return}
   await rpc('admin_members','update',{user_id:m.user_id,admin_note:note});notify('已加到備註最前面，原本的備註保留。');d.close();d.remove();await loadMembers();const fresh=memberRows.find(x=>x.user_id===m.user_id);if(fresh)openMember(fresh)});
  for(const x of [sel,f.line_original_name,f.line_custom_name])x.addEventListener('input',refresh);
  const copies=el('div',null,'actions member-copy');if(m.member_code)copies.append(copyButton('複製 LINE 自訂名稱',lineFriendName(m.member_code,m)));if(isCustomer(m))copies.append(copyButton(`複製標籤「${LINE_TAG}」`,LINE_TAG));copies.append(copyNote,addBtn);
  box.append(f,el('h4','客戶備註格式'),preview,copies);refresh();return box}
 async function loadMembers(){const version=epoch;let rows,admins=[];const q=msearch.value.trim();try{rows=await rpc('admin_members','list',{q:owner===true||owner!==false&&(isMemberNoQuery(q)||isOrderCodeQuery(q))?'':q});admins=await rpc('admin_members','admins',{}).catch(()=>[])}catch(e){if(missing(e)){mlist.replaceChildren(el('p','會員資料庫尚未套用。','muted'));return}throw e}if(version!==epoch)return;
  // 會員中心 P1：會員編號與帳號分類只有 Jacky 本人讀得到（owner_members）；其他帳號 owner=false，名單照舊。
  const numbers=await ownerNumbers();if(version!==epoch)return;
  // 會員中心 P2：最近登入、聯絡管道（owner_roster）；訂單編號搜尋。資料庫還沒套用 P2 就照 P1 顯示。
  let roster=null;orderUser=null;
  if(numbers){roster=await rpc('owner_roster','list').catch(e=>{if(missing(e))return null;throw e});
   if(isOrderCodeQuery(q))orderUser=await rpc('owner_roster','find_order',{code:q}).catch(e=>{if(missing(e))return null;throw e})??'';
   if(version!==epoch)return;if(!ownerToolsReady)ownerTools(!!roster)}
  memberRows=withRoster(withOwnerInfo(rows,numbers),roster);msummary.textContent=memberSummary(memberRows);
  madmins.replaceChildren(admins.length?`管理員 ${admins.length} 位（只能登入後台）`:'');if(owner){msub.hidden=false;fillWho();madmins.append(' ',smallBtn('看內部帳號',()=>showSub('internal')))}renderMembers()}
 function renderMembers(){mlist.replaceChildren();const q=msearch.value.trim();const base=memberRows.filter(m=>isCustomer(m)&&(!owner||(isOrderCodeQuery(q)?orderUser!=null&&m.user_id===orderUser:memberMatches(m,q))));const rows=owner?sortMembersOwner(filterMembers(base,mfilter.value),msort.value):sortMembers(base,msort.value);if(!rows.length){mlist.append(el('p','沒有符合的會員。','muted'));return}
  for(const m of rows){const c=memberCard(m),card=el('article',null,'member-card');card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','開啟會員：'+c.name);
   const head=el('div',null,'member-card-head'),name=el('strong',c.name,'member-card-name');if(m.member_code)name.prepend(el('span',m.member_code,'member-no'));if(c.original)name.append(el('span',c.original,'member-card-original'));head.append(name);for(const t of c.tags)head.append(el('span',t,'member-tag'+(t==='停權'?' is-red':t==='改名'||t==='改資料'?' is-orange':'')));if(c.amount)head.append(el('span',c.amount,'member-card-amount'));
   card.append(head,el('p',c.line,'member-card-line'));if(owner&&m.primary_channel)card.append(el('p',[channelLabel(m.primary_channel)+(m.verify_status==='manual_verified'?'・已核對':m.primary_channel==='unconfirmed'?'':'・未核對'),m.last_sign_in_at?'最近登入 '+taipeiShort(m.last_sign_in_at):'尚無登入紀錄'].filter(Boolean).join('・'),'member-card-meta'));card.onclick=()=>openMember(m);card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openMember(m)}};mlist.append(card)}}
 function openMember(m){const d=el('dialog',null,'member-page');const c=memberCard(m);const close=el('button','關閉','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};
  const bar=el('div',null,'bar');bar.append(el('h2',c.name),close);d.append(bar);if(c.original)d.append(el('p','客人填的名字：'+c.original,'muted member-original'));
  // 客人自己改了資料（Jacky 12/11）：列出來，按「知道了」標籤才消失；紀錄在下方「修改紀錄」永久保留。
  const unseen=Array.isArray(m.unseen_changes)?m.unseen_changes:[];
  if(unseen.length){const box=el('div',null,'member-changed');box.append(el('strong','客人自己改了資料'));
   for(const ch of unseen)for(const line of changeLines(ch))box.append(el('p',taipeiShort(ch.at)+'　'+line));
   const ok=el('button','知道了');ok.type='button';ok.onclick=()=>run(async()=>{ok.disabled=true;await rpc('admin_members','seen',{user_id:m.user_id});d.close();d.remove();await loadMembers();const fresh=memberRows.find(x=>x.user_id===m.user_id);if(fresh)openMember(fresh)});
   box.append(ok);d.append(box)}
  const info=el('dl',null,'member-info');const add=(k,v)=>{if(v){info.append(el('dt',k),el('dd',v))}};
  if(m.member_code)add('會員編號（內部）',m.member_code);if(m.former_codes?.length)add('舊編號（已作廢、不重用）',m.former_codes.join('、'));if(m.kind&&m.kind!=='customer')add('內部分類',KIND_LABEL[m.kind]??m.kind);add('備註',m.admin_note);add('Email',m.email);add('LINE ID',m.line_id);add('FB',m.fb_name);add('註冊',taipeiShort(m.created_at));add('成交',Number(m.paid_orders??0)?`${m.paid_orders} 次・${twd(m.paid_total)}`:'還沒有');
  if(m.must_change_password)add('密碼','待客人改成新密碼');if(m.suspended_at)add('停權',(taipeiShort(m.suspended_at))+(m.suspended_reason?'・'+m.suspended_reason:''));d.append(info);
  if(m.member_code){const copies=el('div',null,'actions member-copy');copies.append(copyButton('複製編號',m.member_code),copyButton('複製「編號｜名稱」',copyLine(m.member_code,memberDisplayName(m))));d.append(copies)}
  if(owner&&'primary_channel' in m)d.append(contactSection(m,d));
  const orders=el('div',null,'member-orders');orders.append(el('p','讀取訂單中…','muted'));d.append(el('h3','訂單'),orders);
  const reset=el('button','重設臨時密碼','alt');reset.type='button';const sus=el('button',m.suspended_at?'解除停權':'停權','alt');sus.type='button';const edit=el('button','編輯資料');edit.type='button';edit.onclick=()=>editMember(m,d);const acts=el('div',null,'actions member-actions');acts.append(edit,reset,sus);d.append(acts);
  reset.onclick=()=>{if(!confirm(`確定要重設 ${m.email} 的密碼？客人下次登入要用臨時密碼，並必須改成新密碼。`))return;run(async()=>{const {data,error}=await client.functions.invoke('members',{body:{action:'reset_password',user_id:m.user_id}});if(error||!data?.temporary_password)throw error||Error('重設失敗，請稍後再試。');d.close();d.remove();showTemporary(m,data.temporary_password);await loadMembers()})};
  sus.onclick=()=>{let reason='';if(m.suspended_at){if(!confirm(`確定要解除 ${m.email} 的停權？客人可以重新登入、下單。`))return}else{reason=prompt(`停權 ${m.email}：客人將不能登入、下單，舊訂單保留。\n原因（選填，只有後台看得到）：`,'');if(reason===null)return}
   run(async()=>{const {data,error}=await client.functions.invoke('members',{body:{action:m.suspended_at?'unsuspend':'suspend',user_id:m.user_id,reason}});if(error||!data?.ok)throw error||Error('操作失敗，請稍後再試。');notify?.(m.suspended_at?'已解除停權。':'已停權。');d.close();d.remove();await loadMembers()})};
  const hist=el('details',null,'member-history'),histBody=el('div');hist.append(el('summary','修改紀錄'),histBody);d.append(hist);
  hist.ontoggle=()=>{if(!hist.open||hist.dataset.loaded)return;hist.dataset.loaded='1';histBody.replaceChildren(el('p','讀取中…','muted'));
   run(async()=>{const list=await rpc('admin_members','history',{user_id:m.user_id});histBody.replaceChildren();if(!list.length){histBody.append(el('p','沒有修改紀錄。','muted'));return}
    for(const h of list){const lines=changeLines(h);const nick=(h.before?.admin_nickname??'')!==(h.after?.admin_nickname??'')?[`備註名：${h.before?.admin_nickname||'（空白）'} → ${h.after?.admin_nickname||'（空白）'}`]:[];
     const all=[...lines,...nick];if(!all.length&&h.by==='owner')all.push('改了備註');histBody.append(el('p',`${taipeiShort(h.at)}　${h.by==='member'?'客人':'你'}：${all.join('；')}`))}})};
  document.body.append(d);d.showModal();
  run(async()=>{const list=await rpc('admin_members','orders',{user_id:m.user_id});orders.replaceChildren();if(!list.length){orders.append(el('p','沒有訂單。','muted'));return}
   for(const o of list){const b=el('button',null,'alt member-order');b.type='button';const st=ownerStatus(o);b.append(el('span',st.label,'status-pill tone-'+st.tone),el('span',`${o.code}・${twd(o.total)}`),el('small',taipeiShort(o.created_at)));b.onclick=()=>{d.close();d.remove();run(()=>openOrder(o.id))};orders.append(b)}})}
 // 後台編輯會員（Jacky 12/11）：備註名／備註只有後台看得到；LINE 名稱／LINE ID／FB 會改到客人的會員資料（舊訂單不變）。
 function editMember(m,page){const d=el('dialog',null,'member-page member-edit');const form=el('form');const inputs={};
  form.append(el('h2','編輯 '+memberCard(m).name));
  for(const [k,label,max] of MEMBER_FIELDS){const wrap=el('label',null,'member-edit-field');wrap.append(el('span',label));
   const input=el(k==='admin_note'?'textarea':'input');input.name=k;input.value=m[k]??'';input.maxLength=max*2;if(k==='admin_note')input.rows=3;if(k==='line_name')input.required=true;
   inputs[k]=input;wrap.append(input);form.append(wrap);
   if(k==='admin_note')form.append(el('p','下面三欄是客人自己的會員資料，改了客人登入也會看到新的；舊訂單上的名字不會變。','muted member-edit-hint'))}
  const save=el('button','儲存');save.type='submit';const cancel=el('button','取消','alt');cancel.type='button';cancel.onclick=()=>{d.close();d.remove()};
  const acts=el('div',null,'actions member-actions');acts.append(save,cancel);form.append(acts);d.append(form);
  form.onsubmit=e=>{e.preventDefault();let payload;try{payload=memberEditPayload(m,Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.value])))}catch(err){alert(err.message);return}
   if(!Object.keys(payload).length){d.close();d.remove();return}
   run(async()=>{save.disabled=true;try{await rpc('admin_members','update',{user_id:m.user_id,...payload})}finally{save.disabled=false}
    notify?.('已儲存會員資料。');d.close();d.remove();page.close();page.remove();await loadMembers();const fresh=memberRows.find(x=>x.user_id===m.user_id);if(fresh)openMember(fresh)})};
  document.body.append(d);d.showModal();inputs.admin_nickname.focus()}
 // Shown once; not kept anywhere. Closing the dialog clears it from the page.
 function showTemporary(m,password){const d=el('dialog',null,'temp-password');const code=el('code',password);const copy=el('button','複製');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(password);copy.textContent='已複製 ✓'}catch{copy.textContent='請手動選取複製'}};
  const close=el('button','關閉（之後不會再顯示）','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};
  d.append(el('h3','臨時密碼（只顯示這一次）'),el('p',m.email),code,copy,el('p','請用 LINE 轉交客人。客人登入後必須先改成自己的新密碼。','muted'),close);document.body.append(d);d.showModal()}
 mload.onclick=()=>autoMembers({force:true});msearch.onchange=()=>{if(owner===true&&!isOrderCodeQuery(msearch.value))renderMembers();else autoMembers({force:true})};msort.onchange=renderMembers;mfilter.onchange=renderMembers;
 // ---------- order detail additions ----------
 // Items with their storefront thumbnail, line totals and the order total.
 async function renderItems(order,body,version){
  const ids=[...new Set(order.order_items.map(i=>i.product_id).filter(Boolean))],thumbs={};
  if(ids.length){const {data}=await client.from('product_images').select('product_id,public_path,sort_order').in('product_id',ids).not('public_path','is',null).order('sort_order');if(version!==epoch)return;
   for(const r of data||[])if(!thumbs[r.product_id])thumbs[r.product_id]=client.storage.from('storefront-thumbnails').getPublicUrl(r.public_path).data.publicUrl}
  const box=el('div',null,'order-items');
  for(const i of order.order_items){const row=el('div',null,'order-item'),img=document.createElement('img');img.alt='';img.loading='lazy';if(thumbs[i.product_id])img.src=thumbs[i.product_id];else img.className='no-thumb';
   const name=el('div',null,'item-name');name.append(el('strong',i.product_name_snapshot),el('small',`NT$ ${i.sale_unit_price_twd} × ${i.quantity}`));row.append(img,name,el('span',`NT$ ${(i.sale_unit_price_twd||0)*i.quantity}`,'item-sum'));box.append(row)}
  const total=el('div',null,'order-total');total.append(el('span','訂單總額'),el('strong',`NT$ ${order.public_subtotal_twd}`));box.append(total);body.append(box);
 }
 // 確認收款視窗（Jacky 12/07）：實收金額預設＝總額，可打數字或算式（350-5），旁邊 −／＋ 短按 1 元、長按連續加減。
 // 少收時選差額算手續費或折讓（預設手續費）；差額 5 元以上再跳一次確認，不到 5 元照實記帳但不吵。
 function payDialog(s,submit){
  const d=el('dialog',null,'temp-password pay-dialog'),input=document.createElement('input');input.inputMode='text';input.value=String(s.total);input.setAttribute('aria-label','實收金額（NT$）');input.autocomplete='off';
  const minus=el('button','−','alt step'),plus=el('button','＋','alt step'),out=el('p',null,'pay-result'),kindBox=el('fieldset',null,'pay-kind');minus.type=plus.type='button';
  minus.setAttribute('aria-label','少 1 元（長按連續）');plus.setAttribute('aria-label','多 1 元（長按連續）');
  kindBox.append(el('legend','差額算'));let kind='fee';for(const [k,label] of [['fee','手續費'],['discount','折讓（少收給客人）']]){const l=el('label'),r=document.createElement('input');r.type='radio';r.name='settle_kind';r.value=k;r.checked=k===kind;r.onchange=()=>{kind=k;show()};l.append(r,document.createTextNode(' '+label));kindBox.append(l)}
  const ok=el('button','確認收款','big-action ok'),cancel=el('button','取消','alt');ok.type=cancel.type='button';
  const read=()=>parseReceived(input.value);
  function show(){const r=read();kindBox.hidden=true;ok.disabled=true;out.className='pay-result';
   if(!r){out.textContent='請輸入金額，例如 345 或 350-5';out.classList.add('bad');return}
   if(r.value<1||r.value>s.total){out.textContent=`= NT$ ${r.value}（要在 1 到 ${s.total} 之間）`;out.classList.add('bad');return}
   const gap=s.total-r.value;ok.disabled=false;
   if(!gap){out.textContent=`= NT$ ${r.value}（全額）`;return}
   kindBox.hidden=false;out.textContent=`= NT$ ${r.value}，比總額少 NT$ ${gap}，記為${SETTLE_KIND[kind]}`;if(gap>=SETTLE_NOTICE_MIN)out.classList.add('warn')}
  // 短按 1 元；按住 0.4 秒後開始連續加減，越按越快。用鍵盤按也照樣 1 元。
  const hold=(btn,delta)=>{let t=null,fast=null;const step=()=>{const r=read(),base=r?r.value:s.total;input.value=String(Math.min(s.total,Math.max(1,base+delta)));show()};
   const stop=()=>{clearTimeout(t);clearInterval(fast);t=fast=null};
   btn.onpointerdown=e=>{e.preventDefault();step();let n=0;t=setTimeout(()=>{fast=setInterval(()=>{step();if(++n===15){clearInterval(fast);fast=setInterval(step,40)}},120)},400)};
   for(const ev of ['pointerup','pointerleave','pointercancel'])btn.addEventListener(ev,stop);btn.onclick=e=>{if(e.detail===0)step()};btn.oncontextmenu=e=>e.preventDefault()};
  hold(minus,-1);hold(plus,1);input.oninput=show;
  const row=el('div',null,'pay-amount');row.append(minus,input,plus);
  ok.onclick=()=>{const r=read();if(!r)return;const gap=s.total-r.value,name=SETTLE_KIND[kind];
   if(gap>=SETTLE_NOTICE_MIN&&!confirm(`實收 NT$ ${r.value}，比總額少 NT$ ${gap}，差額記為${name}並進入待交付？`))return;
   d.close();d.remove();submit({received:r.value,...(gap?{diff_kind:kind}:{}),...(r.expr?{expr:r.expr}:{})},gap?`已確認收款 NT$ ${r.value}（${name} NT$ ${gap}），訂單待交付。`:'已確認收款，訂單待交付。')};
  cancel.onclick=()=>{d.close();d.remove()};
  d.append(el('h3',`確認收款 ${s.code}`),el('p',`訂單總額 NT$ ${s.total}。按下後記一筆收款（時間記為現在），訂單變成「已付款・待交付」。`,'muted'),el('label','實收金額（NT$）'),row,out,kindBox,ok,cancel);
  document.body.append(d);d.showModal();show();input.select();
 }
 // The owner's next step as big buttons; every one asks for confirmation first.
 function renderOwnerActions(order,s,body){const st=ownerStatus(s);if(!st.next)return;
  const bar=el('div',null,'owner-actions'),act=async(action,payload,done)=>{await rpc('admin_checkout',action,{id:order.id,version:order.updated_at,...payload});document.getElementById('orderDetailDialog')?.close();notify(done);await openOrder(order.id,{fresh:true})};
  if(st.next==='pay'){
   const pay=el('button',`✅ 確認收款 NT$ ${s.total}`,'big-action ok');pay.type='button';
   pay.onclick=()=>payDialog(s,(payload,done)=>run(()=>act('confirm_payment',payload,done)));bar.append(pay);
   if(['pending_review','awaiting_payment'].includes(s.status)&&!(s.received>0)){const cancel=el('button','✖ 取消訂單','big-action danger');cancel.type='button';
    cancel.onclick=()=>{const reason=prompt(`取消 ${s.code} 的原因（必填，客人看不到）：`,'');if(reason===null)return;if(reason.trim().length<2){notify('請填寫取消原因（至少 2 個字）。');return}run(()=>act('cancel',{reason:reason.trim()},'訂單已取消，庫存已釋出。'))};bar.append(cancel)}
  }
  if(st.next==='deliver'){const done=el('button','📦 完成交付並扣庫存','big-action ok');done.type='button';
   done.onclick=()=>{if(!confirm(`確定已把 ${s.code} 的商品交給客人？\n按下後會扣除庫存，訂單變成「已完成」。`))return;run(()=>act('complete',{},'已完成交付，庫存已扣除。'))};bar.append(done)}
  body.append(bar);
 }
 // Payment screenshot in a lightbox instead of a new tab.
 function showProof(url){const d=el('dialog',null,'proof-lightbox'),img=document.createElement('img');img.src=url;img.alt='付款截圖';const close=el('button','✕ 關閉','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};d.onclick=e=>{if(e.target===d){d.close();d.remove()}};d.append(close,img);document.body.append(d);d.showModal()}
 return {
  clear(){epoch++;resetSubs();memberLoadedAt=0;memberRows=[];owner=null;ownerCodes=new Map();orderUser=null;mstatus.replaceChildren();msummary.textContent='';settingsBody.replaceChildren();configVersion=null;list.replaceChildren();tabs.replaceChildren();mlist.replaceChildren();document.querySelectorAll('dialog.temp-password,dialog.line-message').forEach(d=>d.remove())},
  async extendOrder(order,body,actions){const version=epoch;let data;try{data=await rpc('admin_checkout','detail',{id:order.id})}catch(error){if(error.code==='P0002'||missing(error))return;throw error}if(version!==epoch)return;
   for(const b of actions.querySelectorAll('button'))if(['編輯資料／品項','完成交付並扣庫存'].includes(b.textContent)||b.textContent==='變更處理狀態'&&!refundable(order))b.remove();else if(b.textContent==='變更處理狀態')b.textContent=refundLabel(order);
   const extra=[...actions.querySelectorAll(':scope > button')];if(extra.length){const more=el('details',null,'advanced-tools');more.append(el('summary','進階：部分收款、退款、退回入庫'),...extra);actions.append(more)}
   const s=data.snapshot,c=s.contact||{},r=data.report;
   const st=ownerStatus(s),head=el('div',null,'checkout-head');head.append(el('h3',`買家自助下單 ${s.code||''}`),el('span',st.label,'status-pill big tone-'+st.tone));body.append(head);
   await renderItems(order,body,version);if(version!==epoch)return;
   const dl=el('dl',null,'checkout-detail');const add=(k,v)=>{if(v){dl.append(el('dt',k),el('dd',v))}};
   if(data.user_id&&owner!==false){if(owner===null)await ownerNumbers().catch(()=>null);if(version!==epoch)return;const code=ownerCodes.get(data.user_id);if(code)add('會員編號（內部）',code)}
   add('LINE ID',c.line_id);add('LINE 名稱',c.line_name);add('Email',c.email);add('FB 名稱',c.fb_name);add('付款方式',s.payment_method==='p8591'?orderMethodName('p8591',p8591Region(s))[0]:METHOD_NAME[s.payment_method]||s.payment_method);if(s.p8591){add('8591 會員編號','No. '+s.p8591.member+(p8591DigitsUnusual(s.p8591.member)?`（${s.p8591.member.length} 位數）`:''));if(s.p8591.payable!=null){add('商品小計',`NT$ ${s.p8591.subtotal}`);add(`8591 手續費（${s.p8591.fee_percent}%，最低 ${s.p8591.min_fee??6} 元，買家負擔）`,`NT$ ${s.p8591.fee}`);add('8591 應付金額',`NT$ ${s.p8591.payable}`)}add('8591 賣場',s.p8591.store_until?`已開（${taipei(s.p8591.opened_at)}），保留至 ${taipei(s.p8591.store_until)}`:`待開賣場，請於 ${taipei(s.p8591.due_at)} 前開立`)}if(s.overseas)add('海外報價',`${overseasCurrency(s.payment_method)[0]}付款；頁面金額 NT$ ${s.total} 為參考價`+(s.overseas.contacted_at?`。已聯繫（${taipei(s.overseas.contacted_at)}），保留至 ${taipei(s.hold_until)}`:`。請於 ${taipei(s.overseas.due_at)} 前用 LINE 聯繫報價，再按「已聯繫」`));
   const st2=data.settlement;if(st2&&st2.gap>0){add('實收金額',`NT$ ${st2.received}`+(st2.expr?`（${st2.expr}）`:''));add(`${SETTLE_KIND[st2.kind]||'差額'}（確認收款時記錄）`,`NT$ ${st2.gap}`)}
   add('會員',data.user_id?'是（已登入下單）':'否（訪客）');
   add('同意條款',s.terms?`版本 ${s.terms}，${taipei(s.terms_accepted_at)}`:'');
   if(r){add('回報金額',`NT$ ${r.amount}`);add('回報付款時間',taipei(r.paid_at));add('帳號末五碼',r.last_five);add('8591 訂單編號',r.order_ref);add('回報時間',taipei(data.reported_at))}
   body.append(dl);
   const warns=paymentWarnings(data.checks);if(warns.length){const box=el('div',null,'payment-warnings');box.append(el('strong','⚠ 可疑付款提醒（只是提醒，請核對銀行入帳再按確認收款）'));const ul=el('ul');for(const w of warns)ul.append(el('li',w));box.append(ul);dl.before(box)}
   if(s.p8591&&p8591DigitsUnusual(s.p8591.member))dl.before(el('p',`編號位數異常，請核對：No. ${s.p8591.member} 是 ${s.p8591.member.length} 位數，一般 8591 會員編號是 6–7 位數（客人已按「確認無誤，送出」）。`,'digits-warning'));
   const open8591=s.p8591&&!s.auto_cancelled&&['pending_review','awaiting_payment'].includes(s.status)&&!(s.received>0);
   if(open8591&&!s.p8591.store_until){const b=el('button','已開專屬賣場');b.type='button';b.onclick=()=>{if(!confirm(`確定已在 8591 ${regionName(s)}為 ${s.code}（No. ${s.p8591.member}）開立專屬賣場，金額 NT$ ${s.p8591.payable}？按下後開始 24 小時倒數，逾時會自動取消。`))return;run(async()=>{const opened=await rpc('admin_checkout','open_store',{id:order.id});document.getElementById('orderDetailDialog')?.close();await openOrder(order.id,{fresh:true});notify('已開專屬賣場，24 小時倒數開始；客人「我的訂單」已同步更新。');showLineMessage(opened.code,opened.p8591.store_until,opened.p8591,p8591Region(opened))})};body.append(b)}
   else if(open8591){const b=el('button','再次複製 LINE 訊息','alt');b.type='button';b.onclick=()=>showLineMessage(s.code,s.p8591.store_until,s.p8591,p8591Region(s));body.append(b)}
   const openOverseas=s.overseas&&!s.auto_cancelled&&['pending_review','awaiting_payment'].includes(s.status)&&!(s.received>0);
   if(openOverseas&&!s.overseas.contacted_at){const b=el('button','📞 已聯繫（開始保留 24 小時）');b.type='button';b.onclick=()=>{if(!confirm(`確定要為 ${s.code}（${c.line_name||''}）開始 24 小時保留？\n按下後會產生 LINE 報價訊息讓你填金額、複製傳給客人；逾時未付款會自動取消。`))return;run(async()=>{const done=await rpc('admin_checkout','contacted',{id:order.id});document.getElementById('orderDetailDialog')?.close();await openOrder(order.id,{fresh:true});notify('已記錄聯繫，保留 24 小時；客人「我的訂單」已同步更新。');showQuoteMessage(done.code||s.code,s.payment_method,done.hold_until)})};body.append(b)}
   else if(openOverseas&&s.hold_until){const b=el('button','再次複製 LINE 報價訊息','alt');b.type='button';b.onclick=()=>showQuoteMessage(s.code,s.payment_method,s.hold_until);body.append(b)}
   if(r?.proofs?.length){const box=el('div',null,'proof-thumbs');body.append(el('h4','付款截圖（連結 5 分鐘內有效）'),box);
    for(const path of r.proofs){const {data:signed,error}=await client.storage.from('payment-proofs').createSignedUrl(path,300);if(version!==epoch)return;if(error||!signed?.signedUrl){box.append(el('p','截圖讀取失敗','muted'));continue}
     const a=document.createElement('a');a.href=signed.signedUrl;a.target='_blank';a.rel='noopener noreferrer';a.onclick=e=>{e.preventDefault();showProof(signed.signedUrl)};const img=document.createElement('img');img.src=signed.signedUrl;img.alt='付款截圖（點一下放大）';a.append(img);box.append(a)}}
   renderOwnerActions(order,s,body);
  }
 };
}
