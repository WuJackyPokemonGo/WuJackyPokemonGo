// 後台客人頁面的「購物餘額」：餘額、每筆增減，店主補償、更正、退現金、退款歸還。資料庫還沒套用時什麼都不顯示。
// 客人只看到一個餘額；這裡分成「客人多付的現金」和「店家補償」。
// 退現金：先預留（扣住餘額）→ 按「開始退款」→ 店主自己退錢 → 填時間和交易序號末 5 碼確認；沒退成就取消加回。這裡不會付款。
// 只有伺服器說「這一次才開始」（started_now）的那個畫面會叫人去退錢。重送、重新整理、別的分頁一律先請店主查有沒有退過。
// 「現在去退錢」只留很短：切走、斷線、出錯、做別的餘額操作、過 60 秒，或查到狀態變了，就先收掉，再查同一筆。
// 每次查詢都編號：較新的結果已經用上，或中途切走、斷線，舊回應就不能再改畫面。查到的「還沒結案」只從送出查詢起算 10 秒有效。
// 只有店主能操作；其他管理員只能看。系統自動發的（無卡存款差額）會標明，並列出按下確認收款的人。
import {taipeiShort} from './checkout-service.mjs';
import {nt} from './order-focus.mjs';
import {taipeiTimestamp} from './operations-service.mjs';
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const order=e=>e.order_code?`訂單 ${e.order_code}`:'訂單';
export const CHANNELS=[['linepay','LINE Pay'],['jkopay','街口轉帳'],['transfer','轉到客人指定的帳戶']];
// [送給伺服器的動作, 額外欄位, 名稱]。更正分兩種來源，免得把客人的錢當成補償扣掉。
export const CREDIT_ACTIONS=[['grant',{},'店家補償（加）'],['overpaid',{},'客人多付的現金（加）'],['cash_out',{},'退現金（先預留）'],['restore',{},'退款歸還餘額（加回訂單用掉的）'],['restore_undo',{},'撤回退款歸還（扣回）'],['adjust',{pool:'comp'},'更正店家補償（可加可減）'],['adjust',{pool:'cash'},'更正客人的現金（可加可減）']];
export function creditEntryText(e){const code=e.order_code?`（${order(e)}）`:'';return e.source==='round_up'?`無卡存款差額（${order(e)}）`:e.source==='overpaid'?`客人多付的現金${code}`:e.kind==='cash_out_cancel'?`退現金取消，加回${e.channel?'・'+(CHANNELS.find(c=>c[0]===e.channel)?.[1]??e.channel):''}${code}`:e.kind==='restore_undo'?`${order(e)} 退款歸還撤回，扣回`:e.kind==='cash_out'?`${{pending:'退現金預留中',cancelled:'退現金（已取消）'}[e.state]??'已退現金'}・${CHANNELS.find(c=>c[0]===e.channel)?.[1]??e.channel}${code}`:e.source==='converted'?(e.kind==='grant'?'舊會員折扣轉入':'退回舊會員折扣'):e.kind==='hold'?`${order(e)} 折抵`:e.kind==='return'?`${order(e)} 取消，歸還`:e.kind==='restore'?`${order(e)} 退款，歸還`:e.kind==='adjust'?(e.cash?'店主更正・客人的現金':'店主更正・店家補償'):'店主補償'}
export const signed=n=>(n<0?'−':'+')+nt(Math.abs(n));
// 同時動到兩種來源的（下單折抵、歸還）才需要寫拆分。
export const splitText=e=>e.cash&&e.cash!==e.amount?`客人的現金 ${signed(e.cash)}、店家補償 ${signed(e.amount-e.cash)}`:'';
// 只有更正可以是負數；其他都填正數，扣掉的由系統記。
export function creditInput(kind,v){const s=String(v??'').trim().replace(/[−－]/g,'-').replace(/^[+＋]/,''),n=Number(s);if(!/^-?\d+$/.test(s)||Math.abs(n)>100000||kind!=='adjust'&&n<0||n===0&&kind!=='restore')throw Error(kind==='adjust'?'更正金額請填不是 0 的整數，扣掉請加負號，例如 -30。':kind==='restore'?'金額請填 0 到 100000 的整數。':(kind==='grant'?'補償金額':'金額')+'請填 1 到 100000 的整數。');return n}
// 部分退款建議拆分（D=B）：現金＝floor(總額×實付現金／實付合計)，尾差放餘額。和資料庫 credit_split 相同。
export function refundSplit(cashPaid,creditUsed,total){const cash=Number(cashPaid)||0,used=Number(creditUsed)||0,sum=cash+used,n=Number(total)||0;if(sum<=0||n<=0)return {cash:0,balance:0};if(n>=sum)return {cash,balance:used};const c=Math.floor(n*cash/sum);return {cash:c,balance:n-c}}
// 這一次退款總額的建議。最後一次把剩下的現金和餘額一次退完。
export function refundLeft(back,total){const leftCash=Number(back?.cash_left_refund)||0,leftBal=Number(back?.balance_left)||0,remain=leftCash+leftBal,n=Number(total)||0;if(n<=0||remain<=0)return {cash:0,balance:0};if(n>=remain)return {cash:leftCash,balance:leftBal};const split=refundSplit(back?.cash_paid,back?.used,n);let cash=Math.min(split.cash,leftCash),balance=n-cash;if(balance>leftBal){balance=leftBal;cash=Math.min(n-balance,leftCash)}return {cash,balance}}
// 已有退款事件時，建議只看這個事件存下來的拆分和還沒完成的金額。新的一次才照原比例拆。
export function refundSuggest(back,total){if(back?.refund_event&&back.event_total!=null&&Number(total)===Number(back.event_total))return {cash:Number(back.suggest_cash)||0,balance:Number(back.suggest_balance)||0};return refundLeft(back,total)}
export function creditError(e){const m=String(e?.message??'');if(/More than the suggested amount|Refund split differs from the suggestion/.test(m))return Object.assign(Error('這次還的餘額和照比例建議的金額不同，這次沒有歸還。'),{overSuggest:true,suggest:Number(e.details??e.detail??0)});
 if(/Cash refund exceeds cash paid/.test(m))return Error('超過這張訂單實付、還沒退的現金，這次沒有記錄。');
 if(/Refund exceeds the amount paid/.test(m))return Error('退現金加上還餘額，超過這張訂單實際付過的總額，這次沒有更改。');
 if(/manual_mixed_partial/.test(m))return Error('這筆是混合付款的部分退款，請手動處理（不要用系統退款）');
 if(/Refund changed on another screen/.test(m))return Error('這張訂單的退款剛才在別的畫面有變動，這次沒有更改。請重新開啟後再看最新金額。');for(const [re,text] of [[/Only the owner/,'只有店主本人可以更改餘額。'],[/Not enough credit/,'餘額不夠扣，這次沒有更改。退現金只能退「客人多付的現金」；還沒預留成功，先不要退錢。請重新開啟客人頁面，看最新的餘額。'],[/More than the credit used/,'超過這張訂單還沒歸還的餘額，這次沒有更改。'],[/used no credit/,'這張訂單沒有用到購物餘額。'],[/Record the refund first/,'請先在訂單記錄實際退給客人的現金，再歸還餘額。還沒收款的訂單取消時會自動歸還。'],[/More than the credit returned/,'超過這張訂單已經歸還的餘額，這次沒有更改。'],[/Another cash refund is waiting/,'這位客人還有一筆退現金在預留中，請先確認或取消那一筆。先不要退錢。'],[/More than the extra cash/,'超過這張訂單多付、還沒退的現金，這次沒有預留。先不要退錢。不是退這張單的差額，就不要填訂單編號。'],[/already closed/,'這筆退現金已經在別的畫面確認或取消了。不要再退錢；請重新開啟客人頁面看最新狀態。'],[/Press start before paying/,'請先按「開始退款」再退錢；還沒開始的不能確認。'],[/Do not put account numbers/,'原因只寫為什麼，不要填帳號、卡號或電話。'],[/Request key conflict/,'這次的內容和上次送出的不同，上次那一筆可能已經成功。先不要退錢，請重新開啟客人頁面看最新狀態。'],[/changed on another screen/,'這筆退款剛才在別的畫面有變動，這次沒有取消。不要退錢；先看下面的最新狀態，再查付款紀錄。'],[/reported as paid/,'這筆已經填過付款時間和序號，不能取消加回。請把下面填完結案。'],[/Check the payment record first/,'這筆已經開始退款，要先查付款紀錄、確定沒有退出去才能取消。這次沒有取消。'],[/Check the refund time/,'請填實際退款時間（不能晚於現在）和交易序號末 5 碼（英文或數字）。'],[/Order not found for this member/,'找不到這位會員的這張訂單，請核對訂單編號。'],[/Check the credit details/,'金額、方式、訂單編號或原因有誤，請檢查後再送出。']])if(re.test(m))return Error(text);return e}
// 這筆退款已經結束：不管是重送還是舊頁面，都不能再退錢。
export const closedText=q=>`退款 ${q.code} 已經${{done:'確認退給客人',cancelled:'取消並加回餘額'}[q.state]??'結束'}，不要再退錢。`;
// 送出預留後要說的話，照伺服器回的這一筆現在的狀態，不照「剛才送出成功」。回傳 [文字, 是不是警告]。
export function reservedText(q){if(!['pending','done','cancelled'].includes(q?.state))return ['不確定這筆預留的狀態。先不要退錢，請重新開啟客人頁面查看。',true];if(q.state!=='pending')return [closedText(q),true];if(q.started_at)return [`退款 ${q.code} 已經開始，可能退過了。先查付款紀錄，不要直接再退。`,true];return [`已預留 ${nt(q.amount)}（${q.code}）。還不要退錢，先按「開始退款」。`,false]}
// 後台的退款編號：完整編號的前 8 碼，只給人核對，可能剛好相同；系統操作一律用完整編號。
export const refundCode=e=>{const id=e.kind==='cash_out'?e.id:e.kind==='cash_out_cancel'?e.ref:'';return id?String(id).slice(0,8).toUpperCase():''};
// 同一筆退款現在怎麼了（從最新明細找）；不在待處理裡就是已結束。
export function refundNow(d,c){const p=d.pending_cash_out;if(p?.id===c.id)return {...p,state:'pending'};const e=d.entries.find(x=>x.id===c.id);return {code:c.code,state:e?.state==='cancelled'?'cancelled':e?.state==='done'?'done':'closed'}}
// 付款指示最多 60 秒；每 4 秒查一次；每次查到的狀態從送出查詢起算 10 秒內有效。
const LIVE_MS=6e4,CHECK_MS=4e3,FRESH_MS=1e4;
export const ONE_SCREEN='一次只用一個畫面退款。已送出、處理中或結果不明，請勿再轉帳，也不要取消加回。先查交易明細，確認未扣款且沒有處理中的交易，才能取消。';
export function initCredit({rpc,run,notify}){
 const call=(a,p)=>rpc('admin_member_credit',a,p).catch(e=>{throw creditError(e)}),missing=e=>['PGRST202','42883'].includes(e?.code);let current=null;
 // 回傳 {box,dispose}：會員視窗關閉（按鈕或 Esc）時一定要呼叫 dispose。同時只有最後打開的那一個會員視窗有效。
 function memberSection(m){current?.dispose();const box=el('section',null,'member-credit'),self={box,dispose};box.hidden=true;current=self;
  // 送出請求的視窗還開著，而且是目前操作的那一個；不是的話，回應一律不畫、不通知。
  const open=()=>current===self&&box.isConnected&&box.closest('dialog')?.open!==false;
  // sent／applied：查詢序號和目前畫面用的序號。epoch：切走、斷線、任何動作都加一，之前送出的查詢一律作廢。
  // ended：看過已結案的退款（完整編號），之後不再當成待處理。pay：正在顯示的付款指示；confirming：開始後還在再查一次。
  let sent=0,applied=0,epoch=0,busy=false,checking=-1,panel=null,pay=null,confirming='',poll=0,expire=0;const ended=new Map();
  const hush=()=>{epoch++;clearInterval(poll);clearTimeout(expire);const had=pay||confirming;pay=null;confirming='';if(had)panel?.paint()};
  const ask=async(action,p={})=>{const q={n:++sent,epoch,at:Date.now()};q.d=await call(action,{user_id:m.user_id,...p});for(const e of q.d.entries??[])if(e.kind==='cash_out'&&['done','cancelled'].includes(e.state))ended.set(e.id,e.state);const x=q.d.request;if(x&&['done','cancelled'].includes(x.state))ended.set(x.id,x.state);return q};
  // 舊回應：視窗關了、更新的結果已經用上，或把已結案的退款說成待處理。
  const stale=q=>!open()||q.n<applied||ended.has(q.d.pending_cash_out?.id);
  const same=(p,c)=>!!p&&p.id===c.id&&p.started_at===c.started_at&&!p.claimed_at===!c.claimed_at;
  const use=q=>{if(stale(q))return false;applied=q.n;draw(q.d);return true};
  const allowed=(q,c)=>!stale(q)&&q.epoch===epoch&&Date.now()-q.at<FRESH_MS&&!document.hidden&&navigator.onLine!==false&&same(q.d.pending_cash_out,c)&&!!c.started_at&&!c.claimed_at;
  // 續期只看這次查詢送出的時間；到期由專用的計時器收掉，不等下一次輪詢。
  const renew=q=>{clearTimeout(expire);expire=setTimeout(hush,Math.max(0,Math.min(q.at+FRESH_MS,pay.end)-Date.now()))};
  // 只查同一筆。狀態沒變就保留店主填到一半的內容；變了才換成最新畫面。
  const recheck=async quiet=>{const c=panel?.c;if(!c)return;const q=await ask('list');if(!open()||panel?.c!==c)return;
   if(stale(q)||q.epoch!==epoch){if(ended.has(c.id)){hush();setTimeout(back,0)}return}
   if(same(q.d.pending_cash_out,c)){applied=q.n;if(pay){if(allowed(q,c))renew(q);else hush()}return}
   hush();const now=refundNow(q.d,c);applied=q.n;draw(q.d);if(!quiet)notify(now.state==='pending'?`退款 ${c.code} 在別的畫面有變動。不要再退錢，先看最新狀態、查付款紀錄。`:closedText(now),true)};
  function back(){if(!open()){dispose();return}if(document.hidden||busy||!panel||checking===epoch)return;const mine=checking=epoch;recheck().catch(()=>{if(mine===epoch)hush()}).finally(()=>{if(checking===mine)checking=-1})}
  const away=()=>{hush();if(!document.hidden)back()},home=()=>{hush();back()};
  // 收掉計時器和監聽；已經送出的查詢回來也不會再用。
  function dispose(){hush();panel=null;if(current===self)current=null;document.removeEventListener('visibilitychange',away);window.removeEventListener('pagehide',hush);window.removeEventListener('pageshow',home);window.removeEventListener('online',home);window.removeEventListener('offline',hush)}
  document.addEventListener('visibilitychange',away);window.addEventListener('pagehide',hush);window.addEventListener('pageshow',home);window.addEventListener('online',home);window.addEventListener('offline',hush);
  // 任何會改餘額的動作：先收掉付款指示；出錯就再查待處理的那一筆，把畫面換成最新狀態，再把錯誤說出來。
  // 送出後視窗就關了：不說成功或失敗，也不提要不要退錢，只請店主重新開啟看最新狀態。
  // 直接通知、回傳 null，不丟成錯誤：這句話有會員名稱，不能拿去比對連線錯誤的關鍵字。
  const left=()=>{notify(`剛才關掉了「${m.line_name}」的視窗，購物餘額的動作可能已經完成。請重新開啟這位客人看最新狀態。`,true);return null};
  const act=async(action,p)=>{hush();busy=true;let q;try{q=await ask(action,p)}catch(e){if(open())await recheck(true).catch(()=>{});if(open())throw e;return left()}finally{busy=false}return open()?q:left()};
  const start=async c=>{const q=await act('cash_out_start',{id:c.id});if(!q)return;const x=q.d.request,first=x.state==='pending'&&x.started_now,other=()=>notify(`退款 ${x.code} 已經在別的畫面開始，可能退過了。先查付款紀錄，不要直接再退。`,true);
   if(first)confirming=c.id;use(q);if(!first){if(x.state==='pending')other();else notify(closedText(x),true);return}
   // 第一個開始的也要再查一次：回應可能晚到，這段時間別的畫面可能已經取消或結案。
   let v=null;try{v=await ask('list')}catch{}
   if(!open())return;const mine=panel?.c;
   if(v&&q.epoch===epoch&&Date.now()-q.at<FRESH_MS*2&&mine?.id===c.id&&mine.started_at===x.started_at&&allowed(v,mine)){applied=v.n;confirming='';pay={id:c.id,end:v.at+LIVE_MS};panel.paint();renew(v);poll=setInterval(back,CHECK_MS);notify(`退款 ${x.code} 已開始，請照下面的說明做。`);return}
   // 不能顯示付款指示：舊回應不碰畫面；結果還算新、狀態變了才更新。
   hush();if(v&&!stale(v)&&panel&&!same(v.d.pending_cash_out,panel.c))use(v);else if(panel&&ended.has(panel.c.id))back();
   const now=ended.get(c.id);if(now)notify(closedText({code:x.code,state:now}),true);else if(panel?.c.id!==c.id||panel.c.claimed_at)notify(`退款 ${x.code} 在別的畫面有變動。不要再退錢，先看最新狀態、查付款紀錄。`,true);else notify(`退款 ${x.code} 已開始，但沒有及時查到最新狀態。先查付款紀錄，不要直接退。`,true)};
  const api={act,use,hush,start,keep:q=>{applied=q.n},mode:c=>pay?.id===c.id?'pay':confirming===c.id?'confirming':'',attach:x=>{panel=x}};
  function draw(d){panel=null;box.hidden=false;box.replaceChildren(el('h3','購物餘額'),el('p',`目前餘額 ${nt(d.balance)}`,'credit-balance'),el('p',`客人多付的現金 ${nt(d.cash)}・店家補償 ${nt(d.compensation)}`,'credit-pools'),el('p','沒有期限、沒有最低消費、可以分次用；下單先扣店家補償。店家補償不能換現金。還沒收款就取消會自動歸還；'+(d.refund_mode==='full'?'整筆退款會自動歸還，部分退款要自己按「退款歸還餘額」。':'已收款的退款，先記錄實際退款，再自己按「退款歸還餘額」。'),'muted'));
   if(d.pending_cash_out)box.append(pending(m,d,api));
   if(!d.entries.length)box.append(el('p','還沒有任何紀錄。','muted'));
   for(const e of d.entries){const row=el('div',null,'discount-row');row.dataset.kind=e.kind;row.append(el('strong',signed(e.amount)),el('span',creditEntryText({...e,state:ended.get(e.id)??e.state})),el('small',[taipeiShort(e.created_at),splitText(e),e.source==='order'&&!e.kind.startsWith('restore')?'':e.automatic?'系統自動'+(e.kind==='restore'?'歸還':'發放'+(e.created_by?`（${e.created_by} 確認收款）`:'')):e.created_by?'操作人 '+e.created_by:'',refundCode(e)?'退款編號 '+refundCode(e):'',e.reference?`實際退款 ${taipeiShort(e.refunded_at)}・序號末碼 ${e.reference}`:'',e.note?'末碼和另一筆相同：'+e.note:'',!e.automatic&&e.reason?'原因：'+e.reason:''].filter(Boolean).join('・')));box.append(row)}
   if(d.more){const b=el('button','看更早的紀錄','alt');b.type='button';b.onclick=()=>run(async()=>{hush();let q;try{q=await ask('list',{before:d.entries.at(-1).id})}catch(e){if(open())throw e;return}q.d={...q.d,entries:[...d.entries,...q.d.entries]};use(q)});box.append(b)}
   if(d.owner)box.append(form(m,d,api))}
  // 資料庫還沒套用：只有這一個視窗不顯示。不記在共用的地方，舊視窗晚到的錯誤才不會讓之後的會員都看不到餘額。
  const load=async()=>{let q;try{q=await ask('list')}catch(e){if(missing(e))return;throw e}if(open()&&q.n>=applied){applied=q.n;draw(q.d)}};
  load().catch(()=>{if(!open())return;box.hidden=false;box.replaceChildren(el('p','購物餘額暫時讀不到，不是 0 元。請關閉後再開一次。','muted'))});return self}
 // 預留中的退現金。還沒開始：只能開始或取消。已開始：填時間、序號末碼確認，或查過確定沒退才取消。
 // 要不要說「現在去退錢」由上面的 api.mode 決定：剛剛按下開始、是第一個、又查過一次還是它，而且還在有效時間內。
 function pending(m,d,api){const c={...d.pending_cash_out},how=CHANNELS.find(x=>x[0]===c.channel)?.[1]??c.channel,box=el('section',null,'cash-out-pending'),field=(label,node)=>{const l=el('label',null,'member-edit-field');l.append(el('span',label),node);return l},note=el('p');note.setAttribute('role','status');
  const paint=()=>{const mode=api.mode(c);note.className=c.started_at&&!mode?'muted warn':'muted';note.textContent=!c.started_at?'已預留，餘額已經扣住。還不要退錢：先按「開始退款」，系統會先看這筆有沒有在別的畫面開始退過。':mode==='pay'?`現在用${how}退 ${nt(c.amount)} 給客人，只退這一次；備註可以寫 ${c.code}。退完填下面兩格。`:mode==='confirming'?'已開始，正在確認最新狀態，先不要退錢。'
   :c.claimed_at?`這筆已經填過付款時間，但交易序號末碼和同一天另一筆相同，還沒結案。不要再退錢，也不能取消；請填對的時間和末 5 碼，兩筆真的相同就寫說明。`
   :`${taipeiShort(c.started_at)} 已經開始退款${c.started_by?`（${c.started_by}）`:''}，錢可能已經退出去了。先查${how}的付款紀錄（金額 ${nt(c.amount)}、備註 ${c.code}）：已經退過就直接填下面兩格，不要再退；確定沒有退才按取消，再重新預留。`};
  const button=(t,fn,cls)=>{const b=el('button',t,cls);b.type='button';b.onclick=()=>run(fn);return b};
  api.attach({c,paint});box.append(el('strong',`退現金 ${c.code}：${nt(c.amount)}（${how}${c.order_code?'，訂單 '+c.order_code+' 的差額':'，會員餘額'}）`),note,el('p',ONE_SCREEN,'muted one-screen'));paint();if(!d.owner)return box;
  const no=button('沒有退，取消並加回',async()=>{api.hush();if(!confirm(`${c.started_at?`這筆已經按過「開始退款」。請先查${how}的付款紀錄，確定 ${nt(c.amount)} 真的沒有退出去。\n`:''}確定錢沒有退給「${m.line_name}」？\n取消後 ${nt(c.amount)} 會加回客人的購物餘額。\n\n${ONE_SCREEN}`))return;const q=await api.act('cash_out_cancel',{id:c.id,reason:'沒有退成，取消預留',seen_started_at:c.started_at??null,...(c.started_at?{unpaid_checked:true}:{})});if(!q)return;api.use(q);notify(closedText(q.d.request))},'alt');
  if(!c.started_at){box.append(button('開始退款',()=>api.start(c)),no);return box}
  const f=el('form'),at=document.createElement('input'),tail=document.createElement('input'),memo=document.createElement('input'),same=field('怎麼確認是兩筆不同的退款（例：兩筆付款紀錄的時間和金額都有截圖）',memo),ok=el('button',`已經退給客人 ${nt(c.amount)}`);Object.assign(at,{name:'refunded_at',type:'datetime-local',required:true});Object.assign(tail,{name:'reference',type:'text',required:true,minLength:5,maxLength:5,pattern:'[0-9A-Za-z]{5}',autocomplete:'off'});Object.assign(memo,{name:'note',type:'text',minLength:2,maxLength:200,autocomplete:'off'});ok.type='submit';same.hidden=true;no.hidden=!!c.claimed_at;tail.oninput=at.oninput=()=>{same.hidden=true;memo.required=false;memo.value=''};f.append(field('實際退款時間（台灣時間）',at),field('這筆付款的交易序號末 5 碼（不是帳號）',tail),same,ok,no);box.append(f);
  f.onsubmit=e=>{e.preventDefault();run(async()=>{api.hush();const time=taipeiTimestamp(at.value),ref=tail.value.trim().toUpperCase(),why=same.hidden?'':memo.value.trim();if(!/^[0-9A-Z]{5}$/.test(ref))throw Error('交易序號請填末 5 碼（英文或數字）。');if(!same.hidden&&why.length<2)throw Error('請寫下怎麼確認是兩筆不同的退款（至少 2 個字）。');if(!confirm(`確定已經用${how}退給「${m.line_name}」${nt(c.amount)}？\n退款編號：${c.code}\n實際退款時間：${taipeiShort(time)}\n序號末 5 碼：${ref}${why?`\n和另一筆末碼相同，說明：${why}`:''}\n確認後不能取消。\n\n${ONE_SCREEN}`))return;
   const q=await api.act('cash_out_done',{id:c.id,refunded_at:time,reference:ref,...(why?{note:why}:{})});if(!q)return;const x=q.d.same_reference;
   if(x){api.keep(q);c.claimed_at=q.d.pending_cash_out?.claimed_at??true;no.hidden=true;same.hidden=false;memo.required=true;paint();notify(`還沒結案：同一天已經有一筆 ${nt(x.amount)}（${x.code}，${taipeiShort(x.refunded_at)}）用了相同方式和末碼。同一筆就改填對的時間和末碼；確定是另一筆，請在下面寫說明再送出。不要再退錢。`,true);return}
   api.use(q);notify(closedText(q.d.request))})};return box}
 function form(m,now,api){const fold=el('details',null,'discount-give'),f=el('form'),field=(label,node)=>{const l=el('label',null,'member-edit-field');l.append(el('span',label),node);return l};let id=crypto.randomUUID();
  const kind=el('select'),amount=document.createElement('input'),reason=document.createElement('input'),how=el('select'),code=document.createElement('input'),refundTotal=document.createElement('input');kind.name='kind';how.name='channel';
  CREDIT_ACTIONS.forEach(([v,x,t])=>{const o=el('option',t);o.value=v+(x.pool?':'+x.pool:'');if(v==='cash_out'&&now.pending_cash_out){o.disabled=true;o.textContent='退現金（先處理完上面那一筆）'}kind.append(o)});for(const [v,t] of CHANNELS){const o=el('option',t);o.value=v;how.append(o)}
  Object.assign(amount,{name:'amount',type:'text',inputMode:'numeric',required:true,autocomplete:'off'});Object.assign(reason,{name:'reason',type:'text',required:true,minLength:2,maxLength:200});Object.assign(code,{name:'order_code',type:'text',autocomplete:'off',maxLength:40});Object.assign(refundTotal,{name:'refund_total',type:'text',inputMode:'numeric',autocomplete:'off'});
  const amountField=field('金額（NT$）',amount),howField=field('退現金的方式',how),codeField=field('訂單編號',code),totalField=field('這次應退總額（NT$，現金加餘額）',refundTotal),tip=el('p','','muted credit-tip');
  const paint=()=>{const k=kind.value.split(':')[0];amountField.querySelector('span').textContent=k==='adjust'?'金額（NT$，扣掉請加負號，例如 -30）':k==='restore'?'這次還回的餘額（NT$，可以是 0）':'金額（NT$）';amount.inputMode=k==='adjust'?'text':'numeric';howField.hidden=k!=='cash_out';const back=k.startsWith('restore');codeField.hidden=!['cash_out','overpaid'].includes(k)&&!back;code.required=back;totalField.hidden=k!=='restore';refundTotal.required=k==='restore';codeField.querySelector('span').textContent='訂單編號'+(back?'（必填）':k==='cash_out'?'（退某張單的差額才填；退會員餘額請留空）':'（有就填，方便對帳）');
   const ord=k==='restore'?(now.refund_orders||[]).find(x=>x.order_code===code.value.trim().toUpperCase()):null;if(ord&&!refundTotal.value)refundTotal.value=String(ord.suggest_total??'');if(ord)tip.dataset.plan=`這次建議退現金 ${nt(ord.suggest_cash??0)}、還餘額 ${nt(ord.suggest_balance??0)}。還可退現金 ${nt(ord.cash_left_refund??0)}、還可還餘額 ${nt(ord.balance_left??0)}。`;
   tip.textContent=k==='cash_out'?`先預留、後退錢：按下送出只會扣住餘額，按「開始退款」之後才把錢退給客人。最多 ${nt(now.cash)}（客人多付的現金）。原因只寫為什麼，不要填帳號、卡號或電話。`:k==='overpaid'?'銀行真的多收到的錢才用這個；客人之後可以要求退現金。店家送的請用「店家補償」。':k==='restore'?'部分退款會先照這張單原本的現金和餘額比例，分開建議退現金和還餘額。現金是整數，尾差放餘額。要先在訂單記錄實際退款；建議退現金是 0 時可以只還餘額。只能加回這張訂單用掉、還沒歸還的部分。改了建議金額要再確認一次，原因會記錄。加回後就不能撤回退款，除非先扣回。':k==='restore_undo'?'要撤回退款、恢復這張訂單時才用。客人已經花掉、不夠扣就不能撤回。沒收款就取消、系統自動歸還的訂單不能用這個恢復：請客人重新下單。':''};kind.onchange=paint;paint();
  const go=el('button','送出');go.type='submit';f.append(field('類型',kind),amountField,howField,codeField,totalField,field('原因（必填，只有後台看得到）',reason),tip,go);fold.append(el('summary','補償、退現金或更正'),f);code.oninput=paint;refundTotal.oninput=()=>{const ord=(now.refund_orders||[]).find(x=>x.order_code===code.value.trim().toUpperCase());if(!ord)return;const next=refundSuggest(ord,Number(refundTotal.value)||0);tip.textContent=`這次建議退現金 ${nt(next.cash)}、還餘額 ${nt(next.balance)}。還可退現金 ${nt(ord.cash_left_refund??0)}、還可還餘額 ${nt(ord.balance_left??0)}。改了建議要再確認，原因會記錄。`;if(!amount.value)amount.value=String(next.balance)};
  f.onsubmit=e=>{e.preventDefault();run(async()=>{api.hush();const [k,pool]=kind.value.split(':'),n=creditInput(k,amount.value),why=reason.value.trim(),wj=codeField.hidden?'':code.value.trim(),label=CREDIT_ACTIONS.find(a=>a[0]===k&&a[1].pool===pool)[2].replace(/（.*/,'');if(k==='cash_out'&&now.pending_cash_out)throw Error('這位客人還有一筆退現金在預留中，請先確認或取消那一筆。先不要退錢。');if(why.length<2)throw Error('請填寫原因（至少 2 個字）。');if(k.startsWith('restore')&&!wj)throw Error('請填寫訂單編號。');
   const change=['cash_out','restore_undo'].includes(k)?-n:n;
   if(!confirm(`確定「${label}」？\n會員：${m.line_name}（${m.email}）\n餘額 ${signed(change)}${k==='cash_out'?`\n方式：${CHANNELS.find(c=>c[0]===how.value)[1]}\n這一步只扣住餘額，先不要退錢；按「開始退款」之後再退。`:''}${wj?`\n訂單：${wj}`:''}\n原因：${why}`))return;
   // 沒收到回應時 id 不換，再按一次也只會記一筆。
   const ord=k==='restore'?(now.refund_orders||[]).find(x=>x.order_code===wj):null,eventTotal=k==='restore'?creditInput('grant',refundTotal.value||ord?.suggest_total):null;
   if(k==='restore'&&!ord)throw Error('這張訂單現在不能從這裡還餘額。請重新開啟客人頁面。');
   if(k==='restore'&&ord.manual_mixed_partial&&n!==Number(ord.balance_left))throw Error('這筆是混合付款的部分退款，請手動處理（不要用系統退款）');
   const undoOrd=k==='restore_undo'?(now.refund_orders||[]).find(x=>x.order_code===wj):null;
   const send=(x={})=>api.act(k,{id,amount:n,reason:why,...(pool?{pool}:{}),...(k==='cash_out'?{channel:how.value}:{}),...(wj?{order_code:wj}:{}),...(ord?{refund_version:ord.refund_version,refund_event:ord.refund_event,refund_total:eventTotal}:{}),...(undoOrd?{refund_version:undoOrd.refund_version,refund_event:undoOrd.refund_event}:{}),...x});let q;
   // D=B：和建議不同就要再確認一次；原因必填，會寫進紀錄。
   try{q=await send()}catch(e){if(!e?.overSuggest)throw e;if(!confirm(`照這張單原本的現金和餘額比例，這次建議還 ${nt(e.suggest)}，你填的是 ${nt(n)}。\n確定要改成這個金額？\n原因會記錄：${why}`))return;q=await send({over_ok:true,split_ok:true})}
   if(!q)return;id=crypto.randomUUID();if(k==='cash_out')notify(...reservedText(q.d.request));else notify(`餘額已更新：${signed(change)}，目前 ${nt(q.d.balance)}。`);api.use(q)})};
  return fold}
 return {memberSection,clear(){current?.dispose()}}}
