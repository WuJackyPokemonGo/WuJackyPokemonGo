// Owner tools for self checkout: settings, order list, order detail additions and members.
// Passwords are never stored or shown here except a temporary password, once, right after a reset.
import {p8591LineMessage,taipeiShort,p8591DigitsUnusual,ownerStatus,paymentWarnings,p8591Region,P8591_REGION_NAME,orderMethodName,OTHER_METHODS,isOverseas,overseasCurrency,parseReceived,SETTLE_NOTICE_MIN,SETTLE_KIND,settlementPill,overseasLineMessage} from './checkout-service.mjs';
import {nt,nextStep,deadlineText,mainAmount,reconcile,actionKind,actionQueue,waitText,refundDone,REMIND_CHOICES} from './order-focus.mjs';
import {guardForm} from './admin-message.mjs';
import {createOpenOrders} from './open-orders.mjs';
import {noteBox,noteLine,noteTitle,noteForConfirm,createNotes,fillNotes} from './order-note.mjs';
import {createReminders,createSound,createAlerts,newsText,SOUND_TEXT,POLL_MS} from './order-alerts.mjs';
import {timingView,rulesText,paidInput,secondsOf,isoToTaipeiInput} from './payment-timing.mjs';
import {memberSummary,sortMembers,memberCard,memberEditPayload,changeLines,MEMBER_FIELDS,SORTS,twd,memberError,MEMBER_FRESH_MS,withOwnerInfo,isCustomer,isMemberNoQuery,memberNoMatches,memberDisplayName,copyLine,CHANNELS,channelLabel,contactNote,prependNote,lineFriendName,LINE_TAG,withRoster,FILTERS,filterMembers,OWNER_SORTS,sortMembersOwner,isOrderCodeQuery,memberMatches,KIND_LABEL,ACTIVITY_TYPES,activityLine,groupByDay,taipeiDayRange,overviewTiles,OVERVIEW_FRESH_MS} from './member-roster.mjs';
import {createReminder,paymentChange} from './active-checkout-ui.mjs';
import {initDiscounts,orderDiscountRows,refundWarning,cancelledCreditNote} from './discount-admin-ui.mjs';
import {initCredit} from './credit-admin-ui.mjs';
// 無卡存款差額不自動轉餘額的原因（資料庫 private.checkout_deposit 的 why）。
const DEPOSIT_WHY={no_consent:'訂單沒有客人同意存到整百的紀錄',no_report:'客人還沒回報付款',report_amount:'客人回報的金額和應存金額不同',warnings:'付款有可疑提醒',no_member:'找不到會員帳號'};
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
// 「現在要處理」清單：今日總覽和訂單管理共用。等待文字帶著起點，之後不用重讀資料就能更新。
export function actionRows(orders,open,now=Date.now(),notes=null){const rows=actionQueue(orders,now);if(!rows.length)return [el('p','目前沒有要處理的訂單。','muted')];
 const list=rows.map(r=>{const row=el('div',null,'action-row'+(r.late?' is-late':'')),o=r.order,wait=el('span',`${r.late?'⚠ ':''}${r.basis}${r.text}`,'action-wait');wait.dataset.since=String(now-r.waited);wait.dataset.basis=(r.late?'⚠ ':'')+r.basis;
  const main=el('div',null,'action-main');main.append(el('span',r.label,'status-pill today-'+r.kind),wait);
  const info=el('div',null,'action-info');info.append(el('strong',nt(o.total)),el('span',[o.contact?.line_name,o.code,METHOD_NAME[o.payment_method]&&o.payment_method!=='p8591'?METHOD_NAME[o.payment_method]:o.payment_method==='p8591'?orderMethodName('p8591',p8591Region(o))[0]:''].filter(Boolean).join('・')));
  if(paymentWarnings(o.checks).length)info.append(el('span','付款有可疑處，先對帳','action-late'));
  if(o.manual)main.append(el('span','手動訂單','status-pill today-other'));if(['money','refund'].includes(r.kind))info.append(el('span',nextStep(o),'action-step'));
  const b=el('button','處理');b.type='button';b.setAttribute('aria-label',`處理 ${o.code}：${r.label}`);b.dataset.order=o.id;b.onclick=()=>open(o.id);row.append(main,info,b);if(o.customer_note!==undefined||!notes)row.append(noteLine(o.customer_note,noteTitle(!o.manual&&o.self!==false)));return row});
 if(notes)fillNotes(notes,rows.map((r,i)=>[r.id,list[i],r.order]).filter(x=>x[2].customer_note===undefined),m=>list[0].before(m));return list}
// 清單上方和下方的提醒：讀不完整要說，不能安靜漏掉。
export function actionView(data,open,now=Date.now(),notes=null){const missing=data.missing?.action||0,rows=missing&&!actionQueue(data.orders,now).length?[]:actionRows(data.orders,open,now,notes);
 return [...(data.failed?[el('p','手動訂單和退款讀取失敗，這份清單可能不完整，請按「重新整理」。','note-failed')]:[]),...rows,...(missing?[el('p',`還有 ${missing} 筆沒列出，請到「訂單管理」的自助下單訂單查看。`,'note-failed')]:[])]}
export function refreshWaits(root,now=Date.now()){for(const w of root.querySelectorAll('.action-wait[data-since]'))w.textContent=w.dataset.basis+waitText(now-Number(w.dataset.since))}
// 這次送出的收款和資料庫記錄的不同：回傳說明；相同就回空字串。first＝記錄的 settlement。
// 讀不到收款紀錄（first 是空的）就不能寫這次輸入的金額：可能是上一次已經記了別的金額。
// 有讀到訂單（snapshot）、沒有一鍵收款紀錄，但已經收足：是用收款紀錄登錄的，照實說，不說「無法確認」。
export function paidBefore(sent,first,snapshot=null){if(!first&&snapshot?.received>=snapshot?.total)return `這張單先前已用收款紀錄收足 NT$ ${snapshot.received}，這次沒有更改。`;if(!first)return '已收款，但無法確認記錄的金額，請核對收款紀錄。';const kind=x=>x?.gap>0?x.kind:null;
 const same=Number(first.received)===sent.received&&(kind(first)??null)===(sent.diff_kind??null);
 return same?'':`這張單先前已記錄收款 NT$ ${first.received}${kind(first)?`（差額記為${SETTLE_KIND[first.kind]||'差額'} NT$ ${first.gap}）`:''}，這次沒有更改。金額不對的話，請用收款紀錄更正。`}
// 自助訂單清單沒列完時的說明；列完了就不顯示。total 來自資料庫：新版回 matched，舊版只有沒搜尋時能用分頁件數。
export function moreNote(data,listed,{state,query}={}){
 const total=data.matched??(query?null:data.counts?.[state]??null);
 if(data.next)return total>listed?`已列出 ${listed}／${total}`:`已列出 ${listed} 筆，還有更早的`;
 if('next' in data)return total>listed?`已列出 ${listed}／${total}，有新的訂單，請重新整理`:'';
 if(total===null)return listed>=200?`只列出最新 ${listed} 筆，可能還有更早的，請輸入更完整的內容`:'';
 return total>listed?`已列出 ${listed}／${total}，其餘請用搜尋`:''}
export function initCheckoutAdminUI({client,readActive=async()=>({state:'missing'}),run,notify,openOrder,showToday=()=>{},messages=null,onListChange=()=>{},orderRows={turn:()=>0,turns:()=>new Map(),versions:()=>new Map()}}){
 // 看過的訂單：WJ 編號和狀態說法，給訂單管理的完整清單用，同一張單只有一種說法。
 // 完整訂單清單要用的 WJ 編號和狀態說法。編號不會變，一直留著；狀態說法會過期：
 // 只有「這批清單讀完之後才讀到」，而且版本、狀態、收退款金額都和清單那一筆相同時才用，否則清單照自己的狀態顯示。
 // 批次是每一筆各自的：清單晚到時，被保留的單筆列維持原本的批次（見 operations-ui 的 singles）。
 // 送出讀取時就記下批次、先後順序和各筆版本（ticket）；回應到達時才取的話，晚到的舊回應會配上新版本，把標籤蓋回舊狀態。
 let readSeq=0;const ticket=()=>({turn:orderRows.turn(),turns:orderRows.turns(),seq:++readSeq,versions:orderRows.versions()});
 const known=new Map(),remember=(orders,read={})=>{for(const o of orders||[]){if(o.manual)continue;const old=known.get(o.id),turn=read.turns?.get(o.id)??read.turn;
  // 較早開始讀的回應不蓋掉較新的
  if(turn!==orderRows.turn(o.id)||old?.seq>read.seq){if(!old)known.set(o.id,{code:o.code});continue}
  known.set(o.id,{code:o.code,label:ownerStatus(o).label,turn,seq:read.seq,version:read.versions.get(o.id),status:o.status,received:Number(o.received||0),refunded:Number(o.refunded||0)})}};
 const orderInfo=o=>{const k=known.get(o?.id);if(!k)return null;
  const same=k.label&&k.turn===orderRows.turn(o.id)&&k.version!==undefined&&k.version===o.updated_at&&k.status===o.status&&k.received===Number(o.received_amount_twd||0)&&k.refunded===Number(o.refund_amount_twd||0);return {code:k.code,label:same?k.label:null}};
 const readOf=new WeakMap(),loadOpen=async()=>{const read=ticket(),list=await openOrders.load();readOf.set(list,read);return list};
 let epoch=0,configVersion=null,state='reported',stateBefore='reported',query='',onOrders=()=>{};const notes=createNotes(client),openOrders=createOpenOrders({client,rpc:(action,payload)=>rpc('admin_checkout',action,payload)});
 async function rpc(fn,action,payload={}){const {data,error}=await client.rpc(fn,{p_action:action,p_payload:payload});if(error)throw error;return data}
 const missing=e=>['PGRST202','42883'].includes(e?.code);
 // ---------- settings ----------
 const settings=el('section',null,'card');settings.append(el('h3','自助下單設定'),el('p','付款資料只在這裡填寫，不會寫進程式。客人回報付款不會自動記為收款。','muted'));
 const openSettings=el('button','讀取自助下單設定');openSettings.type='button';const settingsBody=el('div');settings.append(openSettings,settingsBody);
 const discounts=initDiscounts({rpc,run,notify}),credits=initCredit({rpc,run,notify});document.getElementById('settingsWorkspace')?.append(settings,discounts.site);
 function renderSettings(data){
  configVersion=data.version;const c=data.config;settingsBody.replaceChildren();const form=el('form');
  const switches=el('fieldset');switches.append(el('legend','開關'));for(const [label,key] of [['開放自助下單','enabled'],['允許訪客（不登入）下單','allow_guest_checkout'],['允許客人自行取消未付款訂單','allow_buyer_cancel_unpaid'],['自助下單 Discord 通知','discord_notify']])switches.append(field(label,key,c[key],'checkbox'));form.append(switches);
  for(const [key,name,fields] of METHODS){const fs=el('fieldset');fs.dataset.method=key;fs.append(el('legend',name));for(const [label,k,kind] of fields)fs.append(kind==='checkbox'?field(label,k,c.payment_methods?.[key]?.[k],'checkbox'):kind==='number'?field(label,k,c.payment_methods?.[key]?.[k]??6,'number',k==='min_fee'?{min:0,max:1000,step:1}:{min:0,max:29.99,step:0.01}):field(label,k,c.payment_methods?.[key]?.[k]));form.append(fs)}
  const nums=el('fieldset');nums.append(el('legend','保留與上限'));for(const [label,key,min,max] of [['付款期限分鐘（10–1440）','hold_minutes',10,1440],['期限後仍可回報分鐘（0–1440，期間庫存保留；過了沒回報才取消）','report_grace_minutes',0,1440],['回報後內部核對參考小時（1–72，不顯示給客人；已回報的訂單保留到你核對完）','report_hold_hours',1,72],['每單最多件數（1–99）','max_units',1,99],['每位客人同時未付款訂單上限（1–20，已回報待核對的也算）','max_unpaid_per_buyer',1,20]])nums.append(field(label,key,c[key]??0,'number',{min,max,step:1}));form.append(nums);
  const terms=el('fieldset');terms.append(el('legend','條款'),field('條款版本（修改內容時請一併改版本）','terms_version',c.terms_version),area('中文條款（一行一點）','terms_zh',c.terms_zh,6000),area('英文條款（一行一點）','terms_en',c.terms_en,12000));form.append(terms);
  form.append(field('Turnstile 公開 Site Key','turnstile_site_key',c.turnstile_site_key));
  const check=el('div',null,'notice');form.append(check);
  const read=()=>{const v=Object.fromEntries(new FormData(form));const out={...c,terms_version:v.terms_version,terms_zh:v.terms_zh,terms_en:v.terms_en,turnstile_site_key:v.turnstile_site_key,payment_methods:{}};
   for(const k of ['enabled','allow_guest_checkout','allow_buyer_cancel_unpaid','discord_notify'])out[k]=switches.querySelector(`[name=${k}]`).checked;for(const k of ['hold_minutes','report_grace_minutes','report_hold_hours','max_units','max_unpaid_per_buyer'])out[k]=Number(v[k]);
   for(const [key,,fields] of METHODS){out.payment_methods[key]={};for(const [,k,kind] of fields){const input=form.querySelector(`fieldset[data-method=${key}] [name=${k}]`);out.payment_methods[key][k]=kind==='checkbox'?input.checked:kind==='number'?Number(input.value):String(input.value).trim()}}return out};
  const refreshCheck=()=>{const r=launchChecklist(read());check.replaceChildren(el('strong',r.ready?'開啟前檢查：可以開啟':'開啟前檢查：還不能開啟'));const ul=el('ul');for(const [ok,text] of r.items)ul.append(el('li',(ok?'✓ ':'✗ ')+text));ul.append(el('li','另需在伺服器端設定（此處無法檢查）：Turnstile Secret、允許來源、Discord webhook（Vault），以及 Auth 的 CAPTCHA 與關閉 Email 確認信。'));check.append(ul);const main=switches.querySelector('[name=enabled]');main.disabled=!r.ready&&!main.checked};
  // 改收款設定時，提醒有沒有人在結帳或還沒付款；不擋儲存。
  const reminder=createReminder(readActive);form.oninput=()=>{refreshCheck();reminder.show(paymentChange(c.payment_methods,read().payment_methods))};refreshCheck();
  const save=el('button','儲存已核對設定');form.append(reminder.line,save);
  form.onsubmit=e=>{e.preventDefault();run(async()=>{const version=epoch;const saved=await rpc('admin_checkout','save_settings',{config:read(),version:configVersion});if(version!==epoch)return;renderSettings(saved);notify('自助下單設定已儲存。')})};
  settingsBody.append(form);
 }
 openSettings.onclick=()=>run(async()=>{const version=epoch;try{const data=await rpc('admin_checkout','settings');if(version===epoch)renderSettings(data)}catch(e){if(missing(e)){settingsBody.replaceChildren(el('p','自助下單資料庫尚未套用（等你同意後才會設定）。','muted'));return}throw e}});
 // ---------- 提醒（後台開著時） ----------
 const store=(()=>{try{return window.localStorage}catch{return {getItem:()=>null,setItem(){throw Error('no storage')}}}})();
 const reminders=createReminders(store),sound=createSound({storage:store,AudioCtx:window.AudioContext||window.webkitAudioContext});
 const alertBar=el('section',null,'alert-bar');alertBar.setAttribute('aria-label','提醒');
 const soundBtn=el('button',null,'alt sound-toggle'),checkText=el('span',null,'muted alert-check'),alertNews=el('div',null,'alert-news'),dueBox=el('div',null,'alert-due');soundBtn.type='button';alertNews.setAttribute('role','status');dueBox.setAttribute('role','status');
 const alertTop=el('div',null,'alert-top');alertTop.append(soundBtn,checkText);alertBar.append(alertTop);
 // 新訂單和到點的提醒固定在畫面上方，捲到下面也看得到。
 const alertPin=el('div',null,'alert-pin');alertPin.append(alertNews,dueBox);
 document.getElementById('workspace')?.prepend(alertBar,alertPin);
 const showSound=()=>{const st=sound.state;soundBtn.textContent=(st==='off'||st==='unsupported'?'🔕 ':'🔔 ')+SOUND_TEXT[st];soundBtn.setAttribute('aria-pressed',String(st==='on'||st==='blocked'));soundBtn.disabled=st==='unsupported'};
 soundBtn.onclick=async()=>{const st=sound.state;if(st==='blocked')await sound.unlock();else await sound.set(st==='off');if(sound.state==='on')sound.play();showSound()};
 document.addEventListener('click',async()=>{if(sound.state==='blocked'){await sound.unlock();showSound()}},true);showSound();
 const idleText=`後台開著時，每 ${POLL_MS/60e3} 分鐘檢查一次新訂單`;checkText.textContent=idleText;
 const alerts=createAlerts({doc:document,reminders,sound,fetchList:()=>openOrders.poll(),onChange:onListChange,
  onCheck:({ok,at})=>{showSound();checkText.textContent=ok?`${idleText}・上次 ${taipeiShort(new Date(at).toISOString()).slice(-5)}`:'剛才檢查失敗，稍後會再試；要馬上看請按「重新整理」';refreshWaits(document)},
  onNews:news=>{alertNews.replaceChildren();const b=el('button','查看');b.type='button';b.onclick=()=>{alertNews.replaceChildren();run(showToday)};alertNews.append(el('strong','有'+newsText(news)),b)},
  onDue:(list,fresh=[])=>{messages?.remind(fresh.length?dialogReminder(fresh):null);dueBox.replaceChildren(...list.map(r=>{const box=el('div',null,'due-row'),open=el('button','開啟訂單'),later=el('button','1 小時後再提醒','alt'),ok=el('button','知道了','alt');for(const b of [open,later,ok])b.type='button';
   open.onclick=()=>run(async()=>{if(await openOrder(r.id)!==false)alerts.dismiss(r.id)});later.onclick=()=>alerts.remind(r.id,r.code,'1h');ok.onclick=()=>alerts.dismiss(r.id);
   const act=el('div',null,'actions');act.append(open,later,ok);box.append(el('strong',`提醒：${r.code} 的時間到了`),act);return box}))}});
 // 開著視窗時到點：視窗裡也放一份，但不能從這裡換訂單，免得正在填的東西不見。
 function dialogReminder(list){const box=el('div',null,'dialog-reminder due-row');box.setAttribute('role','status');const act=el('div',null,'actions'),later=el('button','1 小時後再提醒','alt'),ok=el('button','知道了','alt');later.type=ok.type='button';
  later.onclick=()=>{box.remove();for(const r of list)alerts.remind(r.id,r.code,'1h')};ok.onclick=()=>{box.remove();for(const r of list)alerts.dismiss(r.id)};act.append(later,ok);
  box.append(el('strong',`提醒：${list.map(r=>r.code).join('、')} 的時間到了。關掉這個視窗後，可從畫面上方開啟。`),act);return box}
 // 訂單管理最上方的「現在要處理」。點進訂單管理時讀一次。
 const actionPanel=el('section',null,'action-panel'),actionList=el('div');actionPanel.append(el('h3','現在要處理'),actionList);
 const ordersWs=document.getElementById('ordersWorkspace');ordersWs?.querySelector('.bar')?.after(actionPanel);
 async function loadActions(){const version=epoch;let data;try{data=await loadOpen()}catch(e){if(version!==epoch)return;actionList.replaceChildren(el('p',missing(e)?'自助下單資料庫尚未套用。':'讀取失敗，請再點一次「訂單管理」。','muted'));if(missing(e))return;throw e}
  if(version!==epoch)return;alerts.accept(data);remember(data.orders,readOf.get(data));onOrders();actionList.replaceChildren(...actionView(data,id=>run(()=>openOrder(id)),Date.now(),notes))}
 // 關掉訂單視窗後更新清單；讀取要等上一個動作做完，不搶鎖。
 if(ordersWs){new MutationObserver(()=>{if(!ordersWs.hidden)loadActions().catch(()=>{})}).observe(ordersWs,{attributes:true,attributeFilter:['hidden']});
  document.getElementById('orderDetailDialog')?.addEventListener('close',()=>{if(!ordersWs.hidden)loadActions().catch(()=>{})})}
 // ---------- order list ----------
 const panel=el('section',null,'card checkout-panel');panel.append(el('h3','自助下單訂單'),el('p','付款回報只是客人回報；請核對截圖與實際入帳後，在訂單詳情按「確認收款」。','muted'));
 const tabs=el('div',null,'actions'),search=document.createElement('input');search.type='search';search.placeholder='WJ 編號、LINE 名稱、LINE ID、Email 或 8591 編號';search.setAttribute('aria-label','搜尋自助訂單');
 let listTurn=0;const listStatus=el('p',null,'muted list-status'),tabButtons=new Map();listStatus.setAttribute('role','status');
 const load=el('button','讀取自助訂單');load.type='button';const list=el('div'),listMore=el('div',null,'list-more');panel.append(load,tabs,search,listStatus,list,listMore);
 document.getElementById('ordersWorkspace')?.append(panel);
 // 不經過 run：打完字直接點分頁時，搜尋框的 change 會先觸發，不能讓它把按鈕鎖住、吃掉那一下。晚到的舊結果丟棄。
 async function loadList(){const version=epoch,read=ticket(),mine=++listTurn,stale=()=>version!==epoch||mine!==listTurn;let data;listStatus.className='muted list-status';listStatus.textContent='讀取中…';listMore.replaceChildren();markTab();
  try{data=await rpc('admin_checkout','list',{state,q:query})}catch(e){if(stale())return;list.replaceChildren();if(missing(e)){listStatus.textContent='';list.append(el('p','自助下單資料庫尚未套用。','muted'));return}
   listStatus.className='note-failed list-status';listStatus.textContent='自助訂單讀取失敗。';const again=el('button','重試','alt');again.type='button';again.onclick=()=>loadList();list.append(again);return}
  if(stale())return;remember(data.orders,read);onOrders();
  if(!tabButtons.size)for(const [k] of STATES){const b=el('button');b.type='button';b.onclick=()=>{setQuery();state=k;return loadList()};tabButtons.set(k,b);tabs.append(b)}
  showCounts(data);list.replaceChildren();if(!data.orders.length)list.append(el('p','沒有符合的訂單。','muted'));
  addRows(data.orders);showMore(data,data.orders.length,stale);
 }
 function showCounts(data){for(const [k,label] of STATES){const b=tabButtons.get(k);b.textContent=`${label}（${data.counts[k]??0}）`;b.dataset.count=data.counts[k]??0}markTab()}
 function addRows(orders){const shown=[];for(const o of orders){const row=el('div',null,'checkout-row');const st=ownerStatus(o);row.append(el('span',st.label,'status-pill tone-'+st.tone),...(paymentWarnings(o.checks).length?[el('span','⚠ 付款待核對','status-pill tone-red')]:[]),...(settlementPill(o.settlement)?[el('span',settlementPill(o.settlement),'status-pill tone-orange settle-pill')]:[]),el('strong',o.code),el('span',`NT$ ${o.total}・${METHOD_NAME[o.payment_method]||o.payment_method}・${o.contact?.line_name||''}`+(o.p8591?.member?`・8591 No. ${o.p8591.member}${p8591DigitsUnusual(o.p8591.member)?'（位數異常）':''}・8591 應付 NT$ ${o.p8591.payable}`:'')),el('small',[taipei(o.created_at),storeState(o)].filter(Boolean).join('・')));const b=el('button','開啟訂單','alt');b.type='button';b.onclick=()=>run(()=>openOrder(o.id));row.append(b);list.append(row);shown.push([o.id,row])}
  if(shown.length)fillNotes(notes,shown,m=>shown[0][1].before(m));return shown.map(r=>r[1])}
 // 清單一次最多 200 筆：沒列完就寫清楚，資料庫支援翻頁時可以載入更多。
 function showMore(data,listed,stale,focus=false){const head=query?`搜尋「${query}」・${STATE_NAME[state]}`:'',note=moreNote(data,listed,{state,query});listStatus.className='muted list-status';listStatus.textContent=[head,note].filter(Boolean).join('・');listMore.replaceChildren();if(!note)return;
  listMore.append(el('p',note,'muted'));if(!data.next){if('next' in data){const again=el('button','重新整理清單','alt');again.type='button';again.onclick=()=>loadList();listMore.append(again);if(focus)again.focus()}return}const more=el('button','載入更多','alt');more.type='button';listMore.append(more);
  more.onclick=async()=>{if(more.dataset.busy)return;more.dataset.busy='1';more.textContent='讀取中…';const read=ticket();let next;
   try{next=await rpc('admin_checkout','list',{state,q:query,before:data.next})}catch{if(stale())return;delete more.dataset.busy;more.textContent='載入更多';listMore.firstChild.className='note-failed';listMore.firstChild.textContent='沒有載入成功，請再按一次。已列出的訂單不受影響。';return}
   if(stale())return;const at=document.activeElement===more;remember(next.orders,read);onOrders();showCounts(next);const rows=addRows(next.orders);showMore(next,listed+next.orders.length,stale,at&&!rows.length);if(at)rows[0]?.querySelector('button')?.focus()}}
 function markTab(){for(const [k,b] of tabButtons){b.className=(k===state?'':'alt')+(['reported','awaiting_store','awaiting_contact','to_deliver'].includes(k)&&Number(b.dataset.count)>0?' attention':'');b.setAttribute('aria-pressed',String(k===state))}}
 // 有輸入字就先搜全部狀態，再點分頁縮小；清掉字就回到原本的分頁。
 function setQuery(){const q=search.value.trim();if(q===query)return false;if(q&&!query)stateBefore=state;state=q?'all':stateBefore;query=q;return true}
 load.onclick=()=>{setQuery();return loadList()};search.onchange=()=>{if(setQuery())return loadList()};
 // 狀態旁邊只補期限；狀態說法一律用 ownerStatus，不再寫第二次。
 function storeState(o){
  if(o.state==='awaiting_store')return o.p8591?.due_at&&new Date(o.p8591.due_at)<Date.now()?'已超過 12 小時，請盡快開立':`請於 ${taipeiShort(o.p8591.due_at)} 前開立`;
  if(o.state==='store_open')return `保留至 ${taipeiShort(o.p8591.store_until)}`;
  if(o.state==='awaiting_contact')return o.overseas?.due_at&&new Date(o.overseas.due_at)<Date.now()?'已超過 12 小時，請盡快聯繫':`請於 ${taipeiShort(o.overseas.due_at)} 前聯繫`;
  if(o.state==='contacted')return `保留至 ${taipeiShort(o.hold_until)}`;
  return '';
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
 // 每次查詢編號，晚到的舊結果一律丟棄。shownQ＝目前名單是哪個搜尋字的結果；allRows＝手上是全部會員，可以直接在本機篩選。
 let memberSeq=0,shownQ=null,loadingQ=null,allRows=false;
 const clock=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(t);
 function autoMembers({force=false}={}){
  if(memberLoading&&(!force||loadingQ===msearch.value.trim()))return memberLoading;
  if(!force&&memberLoadedAt&&Date.now()-memberLoadedAt<MEMBER_FRESH_MS)return Promise.resolve();
  // 失敗原因已經顯示在名單上方，這裡不再往外丟
  const mine=loadMembers().then(()=>{},()=>{}).finally(()=>{if(memberLoading===mine)memberLoading=null});
  return memberLoading=mine}
 if(customersWs)new MutationObserver(()=>{if(!customersWs.hidden)autoMembers()}).observe(customersWs,{attributes:true,attributeFilter:['hidden']});
 let memberRows=[];
 // 會員中心 P1：null＝還不知道；true＝Jacky 本人；false＝不是（或資料庫尚未套用），之後不再問。
 let owner=null,ownerCodes=new Map();
 async function ownerNumbers(){if(owner===false)return null;const version=epoch;
  try{const r=await rpc('owner_members','numbers');if(version!==epoch)return null;owner=true;ownerCodes=new Map((r?.rows??[]).filter(x=>x.code).map(x=>[x.user_id,x.code]));return r?.rows??[]}
  catch(e){if(version!==epoch)return null;if(missing(e)||e?.code==='42501'||/insufficient_privilege|permission denied/i.test(e?.message||'')){owner=false;ownerCodes=new Map();return null}throw e}}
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
  addBtn.onclick=()=>run(async()=>{const t=contactNote(sel.value,handle());const now=await currentNote(m),note=prependNote(now,t);if(note===String(now??'')){notify('備註裡已經有這段，沒有重複加。');return}
   await rpc('admin_members','update',{user_id:m.user_id,admin_note:note});notify('已加到備註最前面，原本的備註保留。');d.close();d.remove();await loadMembers();const fresh=memberRows.find(x=>x.user_id===m.user_id);if(fresh)openMember(fresh)});
  for(const x of [sel,f.line_original_name,f.line_custom_name])x.addEventListener('input',refresh);
  const copies=el('div',null,'actions member-copy');if(m.member_code)copies.append(copyButton('複製 LINE 自訂名稱',lineFriendName(m.member_code,m)));if(isCustomer(m))copies.append(copyButton(`複製標籤「${LINE_TAG}」`,LINE_TAG));copies.append(copyNote,addBtn);
  const seen=el('p','備註另一位管理員也看得到。','muted');
  box.append(f,el('h4','客戶備註格式'),preview,copies,seen);refresh();return box}
 // 另一位管理員可能剛改過備註：送出前重讀，不用開頁時的舊內容。讀不到這位會員就不送出。
 async function currentNote(m){const row=(await rpc('admin_members','list',{q:m.email??''})).find(x=>x.user_id===m.user_id);if(!row)throw Error('讀不到這位會員最新的備註，沒有送出。請重新整理會員名單再試。');return row.admin_note}
 // 回傳 true＝名單已更新；false＝查詢途中又查了別的（或登出），這次的結果不用。
 async function loadMembers(){
  const version=epoch,seq=++memberSeq,q=msearch.value.trim(),stale=()=>version!==epoch||seq!==memberSeq;
  loadingQ=q;mload.disabled=true;mstatus.className='muted member-status is-loading';mstatus.replaceChildren(el('span','讀取會員中…'));renderMembers();
  try{const done=await fetchMembers(q,stale);if(!done||stale())return false;
   loadingQ=null;mload.disabled=false;memberLoadedAt=Date.now();mstatus.className='muted member-status';mstatus.replaceChildren(el('span','最後更新 '+clock(memberLoadedAt)+'（台北）'));if(done!=='missing')renderMembers();return true}
  catch(error){if(stale())return false;
   loadingQ=null;mload.disabled=false;mstatus.className='member-status is-error';const retry=el('button','重試','alt');retry.type='button';retry.onclick=()=>autoMembers({force:true});
   mstatus.replaceChildren(el('span','會員讀取失敗：'+memberError(error)+' '),retry);renderMembers();throw error}}
 // 全部讀完、而且還是最新的查詢，才一次換上新資料。
 async function fetchMembers(q,stale){
  const all=!q||owner===true||owner!==false&&(isMemberNoQuery(q)||isOrderCodeQuery(q));let rows,admins=[];
  const list=v=>rpc('admin_members','list',{q:v});
  try{rows=await list(all?'':q);admins=await rpc('admin_members','admins',{}).catch(()=>[])}catch(e){if(missing(e)&&!stale()){mlist.replaceChildren(el('p','會員資料庫尚未套用。','muted'));return 'missing'}throw e}if(stale())return false;
  // 會員中心 P1：會員編號與帳號分類只有 Jacky 本人讀得到（owner_members）；其他帳號 owner=false，名單照舊。
  const numbers=await ownerNumbers();if(stale())return false;
  // 先抓了全部、結果不是 Jacky 本人：改用原本的搜尋字重查，不能列出全部會員。
  if(all&&q&&!numbers){rows=await list(q);if(stale())return false}
  // 會員中心 P2：最近登入、聯絡管道（owner_roster）；訂單編號搜尋。資料庫還沒套用 P2 就照 P1 顯示。
  let roster=null,found=null;const optional=e=>{if(missing(e))return null;throw e};
  if(numbers){roster=await rpc('owner_roster','list').catch(optional);if(stale())return false;
   if(isOrderCodeQuery(q)){found=await rpc('owner_roster','find_order',{code:q}).catch(optional)??'';if(stale())return false}
   if(!ownerToolsReady)ownerTools(!!roster)}
  orderUser=found;shownQ=q;allRows=all;
  memberRows=withRoster(withOwnerInfo(rows,numbers),roster);msummary.textContent=memberSummary(memberRows);
  madmins.replaceChildren(admins.length?`管理員 ${admins.length} 位（只能登入後台）`:'');if(owner){msub.hidden=false;fillWho();madmins.append(' ',smallBtn('看內部帳號',()=>showSub('internal')))}
  return true}
 // 名字、編號可以直接在手上的全部會員裡找；訂單編號要問資料庫。
 const localSearch=q=>owner===true&&allRows&&!isOrderCodeQuery(q);
 function renderMembers(){mlist.replaceChildren();const q=msearch.value.trim();
  // 名單和搜尋框對不上時不顯示任何會員，避免點到上一次查詢的人
  if(!localSearch(q)&&q!==shownQ){if(loadingQ!==null||shownQ!==null)mlist.append(el('p',loadingQ===q?'查詢中…':q?`按 Enter 查詢「${q}」。`:'按 Enter 顯示全部會員。','muted member-waiting'));return}
  const byNo=isMemberNoQuery(q)?m=>memberNoMatches(m.member_code,q)?0:1:null,base=memberRows.filter(m=>isCustomer(m)&&(!owner||(isOrderCodeQuery(q)?orderUser!=null&&m.user_id===orderUser:memberMatches(m,q)))),sorted=owner?sortMembersOwner(filterMembers(base,mfilter.value),msort.value):sortMembers(base,msort.value);
  // 客人剛改過資料的排前面
  const changed=m=>m.unseen_changes?.length>0,rows=[...sorted.filter(changed),...sorted.filter(m=>!changed(m))];if(byNo)rows.sort((a,b)=>byNo(a)-byNo(b));if(!rows.length){mlist.append(el('p','沒有符合的會員。','muted'));return}
  for(const m of rows){const c=memberCard(m),card=el('article',null,'member-card');card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','開啟會員：'+c.name);
   const head=el('div',null,'member-card-head'),name=el('strong',c.name,'member-card-name');if(m.member_code)name.prepend(el('span',m.member_code,'member-no'));if(c.original)name.append(el('span',c.original,'member-card-original'));head.append(name);for(const t of c.tags)head.append(el('span',t,'member-tag'+(t==='停權'?' is-red':t==='改名'||t==='改資料'?' is-orange':'')));if(c.amount)head.append(el('span',c.amount,'member-card-amount'));
   card.append(head,el('p',c.line,'member-card-line'));if(owner&&m.primary_channel)card.append(el('p',[channelLabel(m.primary_channel)+(m.verify_status==='manual_verified'?'・已核對':m.primary_channel==='unconfirmed'?'':'・未核對'),m.last_sign_in_at?'最近登入 '+taipeiShort(m.last_sign_in_at):'尚無登入紀錄'].filter(Boolean).join('・'),'member-card-meta'));card.onclick=()=>openMember(m);card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openMember(m)}};mlist.append(card)}}
 // 會員視窗裡只讀的清單：不占用、也不等後台的操作鎖，別的動作還沒回來時也讀得到；讀不到就寫明並可再試。
 function readInto(box,waiting,name,load){box.replaceChildren(el('p',waiting,'muted'));load().catch(()=>{if(!box.isConnected)return;const again=el('button','再讀一次','alt');again.type='button';again.onclick=()=>readInto(box,waiting,name,load);box.replaceChildren(el('p',`${name}暫時讀不到。`,'muted'),again)})}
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
  const orders=el('div',null,'member-orders');const credit=credits.memberSection(m),discount=discounts.memberSection(m);
  // 按鈕、Esc、手機返回鍵都會走到這裡：視窗一關就移除，購物餘額和折扣的計時器、監聽、還在路上的查詢一起作廢。
  d.addEventListener('close',()=>{credit.dispose();discount.dispose();d.remove()});d.append(credit.box,discount.box,el('h3','訂單'),orders);
  const reset=el('button','重設臨時密碼','alt');reset.type='button';const sus=el('button',m.suspended_at?'解除停權':'停權','alt');sus.type='button';const edit=el('button','編輯資料');edit.type='button';edit.onclick=()=>editMember(m,d);const acts=el('div',null,'actions member-actions');acts.append(edit,reset,sus);d.append(acts);
  reset.onclick=()=>{if(!confirm(`確定要重設 ${m.email} 的密碼？客人下次登入要用臨時密碼，並必須改成新密碼。`))return;run(async()=>{const {data,error}=await client.functions.invoke('members',{body:{action:'reset_password',user_id:m.user_id}});if(error||!data?.temporary_password)throw error||Error('重設失敗，請稍後再試。');d.close();d.remove();showTemporary(m,data.temporary_password);await loadMembers()})};
  sus.onclick=()=>{let reason='';if(m.suspended_at){if(!confirm(`確定要解除 ${m.email} 的停權？客人可以重新登入、下單。`))return}else{reason=prompt(`停權 ${m.email}：客人將不能登入、下單，舊訂單保留。\n原因（選填，只有後台看得到）：`,'');if(reason===null)return}
   run(async()=>{const {data,error}=await client.functions.invoke('members',{body:{action:m.suspended_at?'unsuspend':'suspend',user_id:m.user_id,reason}});if(error||!data?.ok)throw error||Error('操作失敗，請稍後再試。');notify?.(m.suspended_at?'已解除停權。':'已停權。');d.close();d.remove();await loadMembers()})};
  const hist=el('details',null,'member-history'),histBody=el('div');hist.append(el('summary','修改紀錄'),histBody);d.append(hist);
  hist.ontoggle=()=>{if(!hist.open||hist.dataset.loaded)return;hist.dataset.loaded='1';
   readInto(histBody,'讀取中…','修改紀錄',async()=>{const list=await rpc('admin_members','history',{user_id:m.user_id});if(!d.open)return;histBody.replaceChildren();if(!list.length){histBody.append(el('p','沒有修改紀錄。','muted'));return}
    for(const h of list){const lines=changeLines(h);const nick=(h.before?.admin_nickname??'')!==(h.after?.admin_nickname??'')?[`備註名：${h.before?.admin_nickname||'（空白）'} → ${h.after?.admin_nickname||'（空白）'}`]:[];
     const all=[...lines,...nick];if(!all.length&&h.by==='owner')all.push('改了備註');histBody.append(el('p',`${taipeiShort(h.at)}　${h.by==='member'?'客人':'你'}：${all.join('；')}`))}})};
  document.body.append(d);d.showModal();
  readInto(orders,'讀取訂單中…','訂單',async()=>{const list=await rpc('admin_members','orders',{user_id:m.user_id});if(!d.open)return;orders.replaceChildren();if(!list.length){orders.append(el('p','沒有訂單。','muted'));return}
   // 先拿到操作鎖才關視窗：別的動作還沒完成時，留在原本的視窗並說明。
   const rows=[];for(const o of list){const b=el('button',null,'alt member-order');b.type='button';const st=ownerStatus(o);b.append(el('span',st.label,'status-pill tone-'+st.tone),el('span',`${o.code}・${twd(o.total)}`),el('small',taipeiShort(o.created_at)));b.onclick=()=>run(()=>{d.close();d.remove();return openOrder(o.id)});const row=el('div',null,'member-order-row');row.append(b);orders.append(row);rows.push([o.id,row])}
   fillNotes(notes,rows,m=>orders.prepend(m))})}
 // 後台編輯會員（Jacky 12/11）：備註名／備註只有後台看得到；LINE 名稱／LINE ID／FB 會改到客人的會員資料（舊訂單不變）。
 function editMember(m,page){const d=el('dialog',null,'member-page member-edit');const form=el('form');const inputs={};let noteNow=null,saving=false;
  form.append(el('h2','編輯 '+memberCard(m).name));
  for(const [k,label,max] of MEMBER_FIELDS){const wrap=el('label',null,'member-edit-field');wrap.append(el('span',label));
   const input=el(k==='admin_note'?'textarea':'input');input.name=k;input.value=m[k]??'';input.maxLength=max*2;if(k==='admin_note')input.rows=3;if(k==='line_name')input.required=true;
   inputs[k]=input;wrap.append(input);form.append(wrap);
   if(k==='admin_note')form.append(el('p','下面三欄是客人自己的會員資料，改了客人登入也會看到新的；舊訂單上的名字不會變。','muted member-edit-hint'))}
  const save=el('button','儲存');save.type='submit';const cancel=el('button','取消','alt');cancel.type='button';cancel.onclick=()=>{if(!guard.ok())return;d.close();d.remove()};
  const acts=el('div',null,'actions member-actions');acts.append(save,cancel);form.append(acts);d.append(form);const guard=guardForm(d,form,undefined,()=>saving);d.addEventListener('close',()=>d.remove());
  form.onsubmit=e=>{e.preventDefault();let payload;try{payload=memberEditPayload(m,Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.value])))}catch(err){alert(err.message);return}
   if(!Object.keys(payload).length){d.close();d.remove();return}
   run(async()=>{saving=save.disabled=true;try{
     if('admin_note' in payload){const now=String(await currentNote(m)??'');if(now!==String(m.admin_note??'')){m.admin_note=now;if(noteNow)noteNow.remove();noteNow=el('p','備註剛被改成：'+(now||'（空白）')+'。你打的內容還在上面，合併後再按一次儲存。','member-status is-error');inputs.admin_note.after(noteNow);inputs.admin_note.focus();return}}
     await rpc('admin_members','update',{user_id:m.user_id,...payload})}finally{saving=save.disabled=false}
    notify?.('已儲存會員資料。');d.close();d.remove();page.close();page.remove();await loadMembers();const fresh=memberRows.find(x=>x.user_id===m.user_id);if(fresh)openMember(fresh)})};
  document.body.append(d);d.showModal();inputs.admin_nickname.focus()}
 // Shown once; not kept anywhere. Closing the dialog clears it from the page.
 function showTemporary(m,password){const d=el('dialog',null,'temp-password');const code=el('code',password);const copy=el('button','複製');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(password);copy.textContent='已複製 ✓'}catch{copy.textContent='請手動選取複製'}};
  const close=el('button','關閉（之後不會再顯示）','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};
  d.append(el('h3','臨時密碼（只顯示這一次）'),el('p',m.email),code,copy,el('p','請用 LINE 轉交客人。客人登入後必須先改成自己的新密碼。','muted'),close);document.body.append(d);d.showModal()}
 mload.onclick=()=>autoMembers({force:true});msearch.oninput=renderMembers;msearch.onchange=()=>{if(localSearch(msearch.value.trim()))renderMembers();else autoMembers({force:true})};msort.onchange=renderMembers;mfilter.onchange=renderMembers;
 // ---------- order detail additions ----------
 // 商品精簡列：縮圖、名稱、件數、小計。先畫文字，縮圖讀到再補。
 function renderItems(order){const pieces=order.order_items.reduce((n,i)=>n+i.quantity,0),box=el('section',null,'line-items');box.append(el('h4',`商品 ${order.order_items.length} 種・共 ${pieces} 件`));
  for(const i of order.order_items){const row=el('div',null,'line-item'),img=document.createElement('img');img.alt='';img.loading='lazy';img.className='no-thumb';img.dataset.product=i.product_id||'';
   row.append(img,el('span',i.product_name_snapshot,'line-name'),el('strong',`× ${i.quantity}`,'line-qty'+(i.quantity>1?' is-many':'')),el('span',i.sale_unit_price_twd==null?'待詢價':nt(i.sale_unit_price_twd*i.quantity),'line-sum'));box.append(row)}
  return box}
 async function loadThumbs(order,box,version){const ids=[...new Set(order.order_items.map(i=>i.product_id).filter(Boolean))];if(!ids.length)return;
  const {data}=await client.from('product_images').select('product_id,public_path,sort_order').in('product_id',ids).not('public_path','is',null).order('sort_order');if(version!==epoch)return;const seen=new Set();
  for(const r of data||[]){if(seen.has(r.product_id))continue;seen.add(r.product_id);for(const img of box.querySelectorAll('img'))if(img.dataset.product===r.product_id){img.src=client.storage.from('storefront-thumbnails').getPublicUrl(r.public_path).data.publicUrl;img.className=''}}}
 // 確認收款視窗（Jacky 12/07）：實收金額預設＝總額，可打數字或算式（350-5），旁邊 −／＋ 短按 1 元、長按連續加減。
 // 少收時選差額算手續費或折讓（預設手續費）；差額 5 元以上再跳一次確認，不到 5 元照實記帳但不吵。
 // draft：上一次被新回報擋下的金額和差額種類，總額沒變才帶回來。
 function payDialog(s,note,submit,draft=null){
  const d=el('dialog',null,'temp-password pay-dialog'),input=document.createElement('input');input.inputMode='text';input.value=draft?.text??String(s.deposit?.auto?s.deposit.deposit:s.total);input.setAttribute('aria-label','實收金額（NT$）');input.autocomplete='off';
  const minus=el('button','−','alt step'),plus=el('button','＋','alt step'),out=el('p',null,'pay-result'),kindBox=el('fieldset',null,'pay-kind');minus.type=plus.type='button';
  minus.setAttribute('aria-label','少 1 元（長按連續）');plus.setAttribute('aria-label','多 1 元（長按連續）');
  kindBox.append(el('legend','差額算'));let kind=draft?.kind??'fee';for(const [k,label] of [['fee','手續費'],['discount','折讓（少收給客人）']]){const l=el('label'),r=document.createElement('input');r.type='radio';r.name='settle_kind';r.value=k;r.checked=k===kind;r.onchange=()=>{kind=k;show()};l.append(r,document.createTextNode(' '+label));kindBox.append(l)}
  const ok=el('button','確認收款','big-action ok'),cancel=el('button','取消','alt');ok.type=cancel.type='button';
  const read=()=>parseReceived(input.value),up=s.deposit?.auto?s.deposit:null;
  function show(){const r=read();kindBox.hidden=true;ok.disabled=true;out.className='pay-result';
   if(!r){out.textContent='請輸入金額，例如 345 或 350-5';out.classList.add('bad');return}
   if(up&&r.value===up.deposit){ok.disabled=false;out.textContent=`= NT$ ${r.value}（訂單 NT$ ${s.total}，多存的 NT$ ${up.extra} 會轉成這位會員的購物餘額）`;return}
   if(r.value<1||r.value>s.total){out.textContent=`= NT$ ${r.value}（要在 1 到 ${s.total} 之間${up?`，或剛好 ${up.deposit}`:''}）`;out.classList.add('bad');return}
   const gap=s.total-r.value;ok.disabled=false;
   if(!gap){out.textContent=`= NT$ ${r.value}（全額${up?`，和應存的 ${up.deposit} 不同，不會自動轉餘額`:''}）`;return}
   kindBox.hidden=false;out.textContent=`= NT$ ${r.value}，比總額少 NT$ ${gap}，記為${SETTLE_KIND[kind]}`;if(gap>=SETTLE_NOTICE_MIN)out.classList.add('warn')}
  // 短按 1 元；按住 0.4 秒後開始連續加減，越按越快。用鍵盤按也照樣 1 元。
  const hold=(btn,delta)=>{let t=null,fast=null;const step=()=>{const r=read(),base=r?r.value:s.total;input.value=String(Math.min(up?.deposit??s.total,Math.max(1,base+delta)));show()};
   const stop=()=>{clearTimeout(t);clearInterval(fast);t=fast=null};
   btn.onpointerdown=e=>{e.preventDefault();step();let n=0;t=setTimeout(()=>{fast=setInterval(()=>{step();if(++n===15){clearInterval(fast);fast=setInterval(step,40)}},120)},400)};
   for(const ev of ['pointerup','pointerleave','pointercancel'])btn.addEventListener(ev,stop);btn.onclick=e=>{if(e.detail===0)step()};btn.oncontextmenu=e=>e.preventDefault()};
  hold(minus,-1);hold(plus,1);input.oninput=show;
  const row=el('div',null,'pay-amount');row.append(minus,input,plus);
  ok.onclick=()=>{const r=read();if(!r)return;
   if(up&&r.value===up.deposit){submit({received:r.value,...(r.expr?{expr:r.expr}:{})},{text:input.value,kind,total:s.total},`已確認收款 NT$ ${s.total}，多存的 NT$ ${up.extra} 已轉成購物餘額，訂單待交付。`,()=>{d.close();d.remove()});return}
   const gap=s.total-r.value,name=SETTLE_KIND[kind];
   if(gap>=SETTLE_NOTICE_MIN&&!confirm(`實收 NT$ ${r.value}，比總額少 NT$ ${gap}，差額記為${name}並進入待交付？`+noteForConfirm(note)))return;
   // 失敗時視窗留著，金額和差額種類都不用重打；成功才關。
   submit({received:r.value,...(gap?{diff_kind:kind}:{}),...(r.expr?{expr:r.expr}:{})},{text:input.value,kind,total:s.total},gap?`已確認收款 NT$ ${r.value}（${name} NT$ ${gap}），訂單待交付。`:'已確認收款，訂單待交付。',()=>{d.close();d.remove()})};
  cancel.onclick=()=>{d.close();d.remove()};
  d.append(el('h3',`確認收款 ${s.code}`),el('p',`訂單總額 NT$ ${s.total}。按下後記一筆收款（時間記為現在），訂單變成「已付款・待交付」。`,'muted'),...(up?[el('p',`客人下單時同意存到整百：應該存 NT$ ${up.deposit}。銀行入帳真的是這個金額再按；只收到 NT$ ${s.total} 就改成 ${s.total}。收到其他金額請先不要按，聯絡客人後人工處理。`,'muted')]:s.deposit?[el('p',`這張單應存 NT$ ${s.deposit.deposit}，這次不會自動把差額轉成購物餘額：${DEPOSIT_WHY[s.deposit.why]||'需要人工核對'}。請先對帳，再照訂單金額確認；銀行真的多收到錢時，請店主到會員頁用「客人多付的現金」補上。`,'muted warn')]:[]),noteBox(note),...(draft?[el('p','已保留你剛才輸入的金額，核對回報後再按確認。','muted pay-kept')]:[]),el('label','實收金額（NT$）'),row,out,kindBox,ok,cancel);
  document.body.append(d);d.showModal();show();input.select();d.scrollTop=0;
 }
 // 動作已經成功，只是畫面沒更新：要說清楚，不能讓人以為失敗又重按。
 const reopened=(opening,done,failed=done+' 但畫面更新失敗，請重新開啟訂單確認，不要重按。')=>Promise.resolve(opening).then(ok=>ok!==false,()=>false).then(ok=>{if(!ok)notify(failed,true);return ok});
 // 前一次其實已經收款成功（只是沒收到回應）時，伺服器不會再改金額；要說清楚記的是哪一個金額。
 async function alreadyPaid(id,payload){let now=null;try{now=await rpc('admin_checkout','detail',{id})}catch{}return paidBefore(payload,now?.settlement,now?.snapshot)}
 // 開著訂單的時候客人才回報付款：先帶店主看回報，這次不取消、也不記收款。沒有新回報就回 false。
 const NEW_REPORT={cancel:'客人剛剛回報付款了，所以這張單還沒有取消。請先核對下面的付款回報；看過後仍要取消，再按一次「取消訂單」。',confirm_payment:'客人剛剛回報付款了，所以這次還沒有記收款。請先核對下面的付款回報，再按一次「確認收款」。',complete:'客人剛剛回報付款了，這次沒有變更。請先核對下面的付款回報。'};
 async function newReport(order,s,action,saved){const now=(await rpc('admin_checkout','detail',{id:order.id})).snapshot;if(!now?.payment_reported||(now.reported_at??null)===(s.reported_at??null))return false;
  if(action!=='cancel')saved?.();document.getElementById('orderDetailDialog')?.close();notify(NEW_REPORT[action],true);await reopened(openOrder(order.id,{fresh:true}),NEW_REPORT[action],'客人剛剛回報付款了，所以這次沒有變更，但訂單畫面更新失敗。請重新開啟訂單，看過付款回報再決定。');return true}
 const cancelDrafts=new Map(),payDrafts=new Map();
 // 主要動作固定在視窗底部；取消訂單放在上面的「其他動作」，和確認收款分開。每顆都保留原本的二次確認。
 function ownerButtons(order,s){const st=ownerStatus(s),kind=actionKind(s),main=[],other=[];if(!st.next)return {main,other};
  const act=async(action,payload,done,saved)=>{try{await rpc('admin_checkout',action,{id:order.id,version:order.updated_at,...payload})}catch(e){if(e?.code==='PT409'&&await newReport(order,s,action,saved))return false;throw e}saved?.();
   if(action==='confirm_payment')done=await alreadyPaid(order.id,payload)||done;document.getElementById('orderDetailDialog')?.close();notify(done);await reopened(openOrder(order.id,{fresh:true}),done)};
  if(st.next==='pay'){
   const waiting=['awaiting_store','awaiting_contact'].includes(kind),pay=el('button',`✅ 確認收款 ${nt(s.total)}`,waiting?'alt':'big-action ok');pay.type='button';
   pay.onclick=()=>{const kept=payDrafts.get(order.id);payDialog(s,order.customer_note,(payload,typed,done,saved)=>{payDrafts.set(order.id,typed);run(async()=>{let kept=false;try{kept=await act('confirm_payment',payload,done,saved)===false}finally{if(!kept)payDrafts.delete(order.id)}})},kept?.total===s.total?kept:null)};(waiting?other:main).push(pay);
   if(['pending_review','awaiting_payment'].includes(s.status)&&!(s.received>0)){const cancel=el('button','✖ 取消訂單','cancel-order');cancel.type='button';
    cancel.onclick=()=>{const reason=prompt(`取消 ${s.code} 的原因（必填，客人看不到）：`+noteForConfirm(order.customer_note),cancelDrafts.get(order.id)??'');if(reason===null)return;cancelDrafts.set(order.id,reason);if(reason.trim().length<2){notify('請填寫取消原因（至少 2 個字）。');return}run(async()=>{if(await newReport(order,s,'cancel'))return;await act('cancel',{reason:reason.trim()},'訂單已取消，庫存已釋出。',()=>cancelDrafts.delete(order.id))})};other.push(cancel)}
  }
  if(st.next==='deliver'){const done=el('button','📦 完成交付並扣庫存','big-action ok');done.type='button';
   done.onclick=()=>{if(!confirm(`確定已把 ${s.code} 的商品交給客人？\n按下後會扣除庫存，訂單變成「已完成」。`+noteForConfirm(order.customer_note)))return;run(()=>act('complete',{},'已完成交付，庫存已扣除。'))};main.push(done)}
  return {main,other};
 }
 const copyBtn=(label,text,say)=>{const b=el('button',label,'alt copy-btn');b.type='button';b.onclick=async()=>{let ok=true;try{await navigator.clipboard.writeText(text)}catch{ok=false}b.textContent=ok?'已複製 ✓':'請長按文字複製';say(ok?`${text} 已複製`:'複製失敗，請長按文字手動複製');setTimeout(()=>{b.textContent=label},2500)};return b};
 // 「提醒我」：只存在這台裝置，後台開著才會響。
 function remindBox(s){const box=el('section',null,'remind-box'),row=el('div',null,'remind-row'),state=el('p',null,'remind-state');state.setAttribute('role','status');
  const draw=()=>{const cur=reminders.get(s.id);row.replaceChildren();for(const [k,label] of REMIND_CHOICES){const b=el('button',label,'alt');b.type='button';b.onclick=()=>{const at=alerts.remind(s.id,s.code,k);if(at==null){state.textContent='這台裝置不能存提醒，沒有設定成功。';return}if(sound.state!=='on')sound.unlock();draw()};row.append(b)}
   if(cur){const off=el('button','取消提醒','alt');off.type='button';off.onclick=()=>{alerts.dismiss(s.id);draw()};row.append(off)}
   state.textContent=cur?`會在 ${taipeiShort(new Date(cur.at).toISOString())} 提醒你${sound.state==='off'?'（聲音目前關閉，只會顯示文字）':''}`:'還沒設定提醒'};
  draw();box.append(el('h4','提醒我'),row,state,el('p','只存在這台裝置，後台開著才會響。關掉後台或手機鎖屏不會響，下次打開後台會補顯示。','muted'));return box}
 // 付款時間判斷與下單當時的設定（order-rules-and-timing.sql）。只提醒；登錄入帳時間不會改訂單狀態。
 // data＝null：資料庫還沒套用或讀取失敗，照樣顯示「無法判斷」。
 function renderTiming(order,s,data,version){
  if(s.p8591||s.overseas)return null;
  const box=el('div'),draw=(d,note,typed)=>{
   const v=timingView(d?.timing);box.replaceChildren();if(!v)return;box.className='payment-timing timing-'+v.tone;
   box.append(el('strong',v.title));const ul=el('ul');for(const line of v.lines)ul.append(el('li',line));if(d)ul.append(el('li','下單當時的設定：'+rulesText(d.rules)));box.append(ul);if(note){const n=el('p',note,'timing-note');n.setAttribute('role','alert');box.append(n)}
   if(!d?.timing)return;
   if(d.terms){const more=el('details');more.append(el('summary',`下單當時的條款（版本 ${d.terms.terms_version||''}）`),el('pre',d.terms.terms_zh||''));box.append(more)}
   const l=el('label','銀行入帳時間（台灣時間）'),i=document.createElement('input');i.type='datetime-local';i.value=isoToTaipeiInput(d.timing.verified_paid_at);l.append(i);
   const sl=el('label','秒（明細有寫才填）'),sec=document.createElement('input');sec.type='text';sec.inputMode='numeric';sec.maxLength=2;sec.value=secondsOf(d.timing);sec.className='timing-seconds';sl.append(sec);
   // 重畫時放回店主正在填的內容（沒改過的才換成最新值）；最新值在上面的文字。送出期間鎖住，免得填到一半被換掉。
   const from=[i.value,sec.value],entered=()=>i.value!==from[0]||sec.value!==from[1]?[i.value,sec.value]:null;if(typed)[i.value,sec.value]=typed;
   const row=el('div',null,'timing-form'),lock=on=>{for(const x of [i,sec,...row.querySelectorAll('button')])x.disabled=on};
   const save=async({paid_at,precision})=>{const mine=entered();let next;lock(true);try{next=await rpc('admin_checkout_timing','set_paid_at',{id:order.id,version:d.paid_version??null,paid_at,...(precision?{precision}:{})})}catch(e){
     // 別的畫面先改過：不覆蓋，換成最新內容讓店主核對。最新內容也讀不到，就照一般錯誤請店主重新載入。
     if(e?.code==='PT409'){const now=await rpc('admin_checkout_timing','get',{id:order.id}).catch(()=>null);if(!now)throw e;const say='入帳時間已在別的畫面改過，這次沒有變更。下面是最新內容，請核對後再決定。'+(mine?'你剛才填的時間還留在欄位裡。':'');if(version===epoch)draw(now,say,mine);notify(say,true);return}
     if(e?.code==='23514'){notify('入帳時間必須在下單之後，而且不能是未來時間。');return}throw e}finally{lock(false)}if(version===epoch)draw(next);notify(paid_at?'已登錄入帳時間，訂單狀態沒有改變。':'已清除入帳時間。')};
   const ok=el('button','登錄入帳時間','alt');ok.type='button';ok.onclick=()=>{const paid=paidInput(i.value,sec.value);if(!paid){notify('請選擇完整的日期和時間；秒數填 0 到 59，沒有就留白。');return}run(()=>save(paid))};
   row.append(l,sl,ok);if(d.timing.verified_paid_at){const clear=el('button','清除','alt');clear.type='button';clear.onclick=()=>run(()=>save({paid_at:null}));row.append(clear)}box.append(row);
  };
  draw(data);return box;
 }
 // Payment screenshot in a lightbox instead of a new tab.
 function showProof(url){const d=el('dialog',null,'proof-lightbox'),img=document.createElement('img');img.src=url;img.alt='付款截圖';const close=el('button','✕ 關閉','alt');close.type='button';close.onclick=()=>{d.close();d.remove()};d.onclick=e=>{if(e.target===d){d.close();d.remove()}};d.append(close,img);document.body.append(d);d.showModal()}
 return {
  loadActions,loadOpen,orderInfo,findCode:async q=>{const read=ticket();remember((await rpc('admin_checkout','list',{state:'all',q})).orders,read)},set onOrders(f){onOrders=f},memberChanges:async()=>{try{return (await rpc('admin_members','list',{})).filter(m=>!m.is_admin&&m.unseen_changes?.length).length}catch(e){if(missing(e))return 0;throw e}},actionRows:data=>actionView(data,id=>run(()=>openOrder(id)),Date.now(),notes),noteRows:(rows,warn)=>fillNotes(notes,rows,warn),acceptList:list=>{remember(list.orders,readOf.get(list));alerts.accept(list)},startAlerts(){alerts.start();showSound()},
  clear(){epoch++;alerts.stop();notes.clear();discounts.clear();credits.clear();known.clear();cancelDrafts.clear();payDrafts.clear();tabButtons.clear();listTurn++;listStatus.textContent='';state=stateBefore='reported';query=search.value='';resetSubs();memberSeq++;memberLoading=null;memberLoadedAt=0;memberRows=[];shownQ=loadingQ=null;allRows=false;mload.disabled=false;owner=null;ownerCodes=new Map();orderUser=null;mstatus.replaceChildren();msummary.textContent='';openOrders.clear();checkText.textContent=idleText;for(const n of [alertNews,dueBox,actionList])n.replaceChildren();settingsBody.replaceChildren();configVersion=null;list.replaceChildren();tabs.replaceChildren();listMore.replaceChildren();mlist.replaceChildren();document.querySelectorAll('dialog.temp-password,dialog.line-message').forEach(d=>d.remove())},
  async extendOrder(order,body,actions){const version=epoch,read={...ticket(),versions:new Map([[order.id,order.updated_at]])},timingData=rpc('admin_checkout_timing','get',{id:order.id}).catch(()=>null);let data;try{data=await rpc('admin_checkout','detail',{id:order.id})}catch(error){if(error.code==='P0002'||missing(error))return;throw error}if(version!==epoch)return;
   for(const b of actions.querySelectorAll('button'))if(['編輯資料／品項','完成交付並扣庫存'].includes(b.textContent)||b.textContent==='變更處理狀態'&&!refundable(order))b.remove();else if(b.textContent==='變更處理狀態')b.textContent=refundLabel(order);
   remember([data.snapshot],read);onOrders();
   const s={...data.snapshot,deposit:data.deposit??null},c=s.contact||{},r=data.report,settled=data.settlement,st=ownerStatus(s),raw=[...body.childNodes],tools=[...actions.querySelectorAll(':scope > button')];
   const live=el('p',null,'sr-only');live.setAttribute('role','status');const say=t=>{live.textContent=t};
   // 1. 第一屏：狀態與下一步、金額、客人 LINE
   const focus=el('section',null,'order-focus'),head=el('div',null,'checkout-head'),amount=mainAmount(s,settled),deadline=deadlineText(s);head.append(el('span',st.label,'status-pill big tone-'+st.tone),el('h3',s.code||''));
   const money=el('div',null,'focus-amount');money.append(el('span',amount.label),el('strong',nt(amount.value)));if(amount.note)money.append(el('small',amount.note));
   const method=s.payment_method==='p8591'?orderMethodName('p8591',p8591Region(s))[0]:METHOD_NAME[s.payment_method]||s.payment_method;
   const who=el('div',null,'focus-line');for(const [label,value] of [['LINE 名稱',c.line_name],['LINE ID',c.line_id],...(s.p8591?.member?[['8591 會員編號',s.p8591.member]]:[])]){const row=el('div',null,'focus-who');row.append(el('span',label,'focus-key'),el('strong',value||'客人沒填'));if(value)row.append(copyBtn('複製',String(value),say));who.append(row)}
   focus.append(head,el('p',nextStep(s,{report:r}),'focus-next'),noteBox(order.customer_note));if(deadline)focus.append(el('p',deadline,'focus-deadline'));focus.append(money,who,el('p',method,'focus-method'),live);body.replaceChildren(focus);
   if(s.p8591&&p8591DigitsUnusual(s.p8591.member))focus.after(el('p',`編號位數異常，請核對：No. ${s.p8591.member} 是 ${s.p8591.member.length} 位數，一般 8591 會員編號是 6–7 位數（客人已按「確認無誤，送出」）。`,'digits-warning'));
   // 2. 對帳
   const cmp=reconcile(s,r),warns=paymentWarnings(data.checks),proofs=el('div',null,'proof-thumbs');let warnBox=null;
   if(r){const box=el('section',null,'reconcile'),nums=el('div',null,'reconcile-nums');box.append(el('h4','對帳'));
    if(warns.length){warnBox=el('div',null,'payment-warnings');warnBox.tabIndex=-1;warnBox.append(el('strong','⚠ 可疑付款提醒（只是提醒，請核對銀行入帳再按確認收款）'));const ul=el('ul');for(const w of warns)ul.append(el('li',w));warnBox.append(ul);box.append(warnBox)}
    const pair=el('div',null,'reconcile-pair');for(const [label,value] of [['應收',cmp?.due??s.total],['客人回報',cmp?.reported]]){const d=el('div');d.append(el('span',label),el('strong',value==null?'沒填':nt(value)));pair.append(d)}box.append(pair);
    if(cmp)box.append(el('p',(cmp.diff?'⚠ ':'✓ ')+cmp.text,'reconcile-diff '+(cmp.diff?'is-off':'is-ok')));
    const facts=el('dl',null,'reconcile-facts');for(const [k,v,cls] of [['帳號末五碼',r.last_five||'沒填','last-five'],['付款時間',r.paid_at?taipeiShort(r.paid_at):'',''],['回報時間',data.reported_at?taipeiShort(data.reported_at):'',''],['8591 訂單編號',r.order_ref,'']])if(v){const d=el('div',null,cls);d.append(el('dt',k),el('dd',v));facts.append(d)}nums.append(facts);
    const side=el('div',null,'reconcile-proof');side.append(el('h5','付款截圖'),proofs,el('small','點圖放大，5 分鐘內有效','muted'));if(!r.proofs?.length)proofs.append(el('p','沒有截圖','muted'));const grid=el('div',null,'reconcile-grid');grid.append(nums,side);box.append(grid);body.append(box)}
   // 付款時間：接在對帳後面、按鈕出現之前就放好，畫面不會跳動
   if(!s.p8591&&!s.overseas){const timing=renderTiming(order,s,await timingData,version);if(version!==epoch)return;if(timing)body.append(timing)}
   // 3. 商品
   const items=renderItems(order),cut=orderDiscountRows(s.discount,s.credit);if(cut)items.append(cut);body.append(items);
   // 有折扣的單退款：提醒照實付金額核對。退款中直接顯示，還沒開始退款的收在進階工具裡。
   const warn=refundWarning(s.discount,s.received,s.credit,data.credit_refund),refunding=s.status==='refund_pending';if(warn&&refunding)body.append(el('p','⚠ '+warn,'refund-discount'));
   const gone=cancelledCreditNote(s,data.credit_refund);if(gone)body.append(el('p',gone,'refund-discount'));
   for(const p of raw)if((s.discount||s.credit?.used>0)&&p.textContent?.startsWith('商品小計'))p.textContent+='（折扣後）';
   // 4. 動作
   const {main,other}=ownerButtons(order,s),open=['pending_review','awaiting_payment'].includes(s.status)&&!s.auto_cancelled&&!(s.received>0);
   if(s.p8591&&open&&!s.p8591.store_until){const b=el('button','🏪 已開專屬賣場','big-action ok');b.type='button';b.onclick=()=>{if(!confirm(`確定已在 8591 ${regionName(s)}為 ${s.code}（No. ${s.p8591.member}）開立專屬賣場，金額 NT$ ${s.p8591.payable}？按下後開始 24 小時倒數，逾時會自動取消。`+noteForConfirm(order.customer_note)))return;run(async()=>{const opened=await rpc('admin_checkout','open_store',{id:order.id});document.getElementById('orderDetailDialog')?.close();const done='已開專屬賣場，24 小時倒數開始；客人「我的訂單」已同步更新。';if(await reopened(openOrder(order.id,{fresh:true}),done))notify(done);showLineMessage(opened.code,opened.p8591.store_until,opened.p8591,p8591Region(opened))})};main.unshift(b)}
   else if(s.p8591&&open){const b=el('button','再次複製 LINE 訊息','alt');b.type='button';b.onclick=()=>showLineMessage(s.code,s.p8591.store_until,s.p8591,p8591Region(s));other.unshift(b)}
   if(s.overseas&&open&&!s.overseas.contacted_at){const b=el('button','📞 已聯繫（開始保留 24 小時）','big-action ok');b.type='button';b.onclick=()=>{if(!confirm(`確定要為 ${s.code}（${c.line_name||''}）開始 24 小時保留？\n按下後會產生 LINE 報價訊息讓你填金額、複製傳給客人；逾時未付款會自動取消。`+noteForConfirm(order.customer_note)))return;run(async()=>{const done=await rpc('admin_checkout','contacted',{id:order.id});document.getElementById('orderDetailDialog')?.close();const say='已記錄聯繫，保留 24 小時；客人「我的訂單」已同步更新。';if(await reopened(openOrder(order.id,{fresh:true}),say))notify(say);showQuoteMessage(done.code||s.code,s.payment_method,done.hold_until)})};main.unshift(b)}
   else if(s.overseas&&open&&s.hold_until){const b=el('button','再次複製 LINE 報價訊息','alt');b.type='button';b.onclick=()=>showQuoteMessage(s.code,s.payment_method,s.hold_until);other.unshift(b)}
   // 5. 更多資料（預設收合）
   const more=el('details',null,'order-more'),dl=el('dl',null,'checkout-detail'),add=(k,v)=>{if(v)dl.append(el('dt',k),el('dd',v))};more.append(el('summary','更多資料（會員、Email、條款、進階工具）'),dl);
   add('下單時間',taipei(s.created_at));add('Email',c.email);add('FB 名稱',c.fb_name);add('會員',data.user_id?'是（已登入下單）':'否（訪客）');add('同意條款',s.terms?`版本 ${s.terms}，${taipei(s.terms_accepted_at)}`:'');
   if(s.p8591?.payable!=null){add('商品小計',nt(s.p8591.subtotal));add(`8591 手續費（${s.p8591.fee_percent}%，最低 ${s.p8591.min_fee??6} 元，買家負擔）`,nt(s.p8591.fee))}if(s.p8591?.opened_at)add('8591 賣場',`已開（${taipei(s.p8591.opened_at)}），保留至 ${taipei(s.p8591.store_until)}`);if(s.overseas?.contacted_at)add('海外聯繫',`已聯繫（${taipei(s.overseas.contacted_at)}），保留至 ${taipei(s.hold_until)}`);
   if(settled?.to_credit>0){add('實際收到（對銀行帳）',nt(settled.received));add('其中貨款',nt(settled.goods));add('其中轉購物餘額',nt(settled.to_credit))}
   else if(settled&&s.credit?.deposit)add('無卡存款差額',`沒有自動轉餘額：應存 ${nt(s.credit.deposit)}，確認的實收是 ${nt(settled.received)}。銀行真的多收到錢時，請店主到會員頁用「客人多付的現金」補上。`);
   if(data.credit_agreed)add('同意存到整百',`${taipei(data.credit_agreed.at)}，條款版本 ${data.credit_agreed.terms_version}，文字版本 ${data.credit_agreed.text_version}；應付 ${nt(data.credit_agreed.payable)}、應存 ${nt(data.credit_agreed.deposit)}、差額 ${nt(data.credit_agreed.extra)}`);
   if(settled&&settled.gap>0){add('實收金額',nt(settled.received)+(settled.expr?`（${settled.expr}）`:''));add(`${SETTLE_KIND[settled.kind]||'差額'}（確認收款時記錄）`,nt(settled.gap))}
   if(warn&&!refunding&&refundable(order))more.append(el('p','⚠ '+warn,'refund-discount'));
   if(tools.length){const t=el('div',null,'more-tools');t.append(...tools);more.append(el('h4','進階：部分收款、退款、退回入庫'),t)}
   const old=el('details',null,'raw-order');old.append(el('summary','收退款明細與完整訂單欄位'),...raw);more.append(old);
   // 錢都退完了：主按鈕就是「標記為已退款」，不用再進工具裡找。
   const mark=refundDone(s)?tools.find(b=>b.textContent===REFUNDED_LABEL):null;
   if(mark){const b=el('button',REFUNDED_LABEL,'big-action ok');b.type='button';b.onclick=()=>mark.click();main.push(b)}
   else if(s.status==='refund_pending'){const b=el('button','打開退款工具','big-action ok');b.type='button';b.onclick=()=>{more.open=true;more.scrollIntoView({block:'start'});more.querySelector('summary').focus({preventScroll:true})};main.push(b)}
   if(other.length){const box=el('section',null,'other-actions');box.append(el('h4','其他動作'),...other);body.append(box)}
   if(st.next||s.status==='refund_pending')body.append(remindBox(s));else if(reminders.get(s.id))alerts.dismiss(s.id);
   body.append(more);
   if(main.length){const bar=el('div',null,'owner-actions');if(warns.length&&st.next==='pay'){const w=el('button',`⚠ ${warns.length} 項可疑，先看原因`,'bar-warning');w.type='button';w.onclick=()=>{warnBox?.scrollIntoView({block:'center'});warnBox?.focus({preventScroll:true})};bar.append(w)}bar.append(...main);body.append(bar)}
   body.classList.remove('is-loading');
   // 圖片和會員編號慢慢補，不佔住按鈕。
   Promise.all([loadThumbs(order,items,version),(async()=>{for(const path of r?.proofs||[]){const {data:signed,error}=await client.storage.from('payment-proofs').createSignedUrl(path,300);if(version!==epoch)return;if(error||!signed?.signedUrl){proofs.append(el('p','截圖讀取失敗','muted'));continue}
    const a=document.createElement('a');a.href=signed.signedUrl;a.target='_blank';a.rel='noopener noreferrer';a.onclick=e=>{e.preventDefault();showProof(signed.signedUrl)};const img=document.createElement('img');img.src=signed.signedUrl;img.alt='付款截圖（點一下放大）';a.append(img);proofs.append(a)}})(),(async()=>{
    // 會員編號（內部）只有 Jacky 本人讀得到，讀不到就不顯示
    if(!data.user_id||owner===false)return;if(owner===null)await ownerNumbers().catch(()=>null);if(version!==epoch)return;const code=ownerCodes.get(data.user_id);if(code)add('會員編號（內部）',code)})()]).catch(()=>{});
  }
 };
}
