// 後台「正在結帳」：今日總覽的區塊，和改價格、改收款設定時的提醒。只讀，不擋任何動作。
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
export const STEP_NAME={cart:'看購物車',form:'填資料',sending:'送出中'};
export const agoText=s=>s<60?'剛剛':Math.floor(s/60)+' 分鐘前';
const missing=e=>['PGRST202','42883'].includes(e?.code);
// 三種結果分清楚：ok 有資料；missing 資料庫還沒套用；failed 讀不到。讀不到絕不當成 0 人。
export function createActiveCheckout(client){return async()=>{try{const {data,error}=await client.rpc('admin_active_checkout');if(error)return {state:missing(error)?'missing':'failed'};
 return Array.isArray(data?.members)&&Number.isInteger(data.unpaid)?{state:'ok',members:data.members,unpaid:data.unpaid}:{state:'failed'}}catch{return {state:'failed'}}}}
export function activeRows(r){if(r.state!=='ok')return [el('p','讀不到「正在結帳」的狀況，請按「重新整理」再試。','note-failed')];
 const rows=[el('p',r.members.length?`${r.members.length} 位會員正在結帳`:'目前沒有人在結帳',r.members.length?'active-count':'muted')];
 for(const m of r.members){const row=el('div',null,'checkout-row');row.append(el('strong',m.name||'（沒有名字）'),el('span',`${STEP_NAME[m.step]||'結帳中'}・${agoText(m.seconds)}`));rows.push(row)}
 rows.push(el('p',`已下單未付款 ${r.unpaid} 筆`,'active-unpaid'),el('p','只列已登入會員，訪客不會列出；5 分鐘沒動靜就當成離開。','muted'));return rows}
// 「正在逛」：匿名的約略人數。統計關掉時沒有數字可看，要說清楚，不能寫成 0 人。
export function createActiveVisitors(client){return async()=>{try{const {data,error}=await client.rpc('admin_active_visitors');if(error)return {state:missing(error)?'missing':'failed'};
 return Number.isInteger(data?.count)&&typeof data.enabled==='boolean'?{state:'ok',count:data.count,enabled:data.enabled,capped:data.capped===true}:{state:'failed'}}catch{return {state:'failed'}}}}
export function visitorRows(r){if(r.state!=='ok')return [el('p','讀不到「正在逛」的人數，請按「重新整理」再試。','note-failed')];
 if(!r.enabled)return [el('p','匿名統計已關閉，沒有人數可以看。','muted')];
 return [el('p',`最近 5 分鐘有動作：約 ${r.count} 人`,'active-count'),el('p',(r.capped?'今天的統計已達每日上限，實際人數可能更多。':'')+'匿名統計，看不到是誰。停著沒動作、停用統計的人不會算進去。','muted')]}
// 今日總覽的區塊：看著總覽時每分鐘更新；離開總覽或登出就停。
export function createActiveBlock({title='正在結帳',rows=activeRows,read,visible,every=60000,doc=document,later=(f,ms)=>setTimeout(f,ms),cancel=t=>clearTimeout(t)}){
 const box=el('section',null,'active-checkout'),body=el('div');box.hidden=true;box.append(el('h3',title),body);let turn=0,timer=null;
 async function load(){const mine=++turn;cancel(timer);const r=await read();if(mine!==turn)return;box.hidden=r.state==='missing';body.replaceChildren(...(r.state==='missing'?[]:rows(r)));if(r.state!=='missing')next(mine)}
 function next(mine){timer=later(()=>{if(mine!==turn||!visible())return;doc.visibilityState==='visible'?load():next(mine)},every)}
 return {box,load,clear(){turn++;cancel(timer);box.hidden=true;body.replaceChildren()}}}
const TAIL={price:'已成立的訂單金額不變；還沒送出的客人會看到「價格已更新」，要重新確認。',
 account:'已成立的訂單仍顯示舊帳號，舊帳戶先不要停用。',payment:'已成立的訂單照下單時的設定，不會跟著變。'};
export function reminderText(kind,r){if(r.state==='missing')return '';if(r.state!=='ok')return '讀不到目前的結帳狀況，請自行確認後再儲存。';
 const names=r.members.map(m=>m.name).filter(Boolean),who=names.slice(0,3).join('、')+(r.members.length>3?' 等':''),parts=[r.members.length?`${r.members.length} 位會員正在結帳${who?`（${who}）`:''}`:'',r.unpaid?`${r.unpaid} 筆已下單未付款`:''].filter(Boolean);
 return parts.length?`提醒：有 ${parts.join('、')}。${TAIL[kind]}`:''}
// 提醒列：kind 是空字串就收起。一分鐘內重複改不重讀。
export function createReminder(read,now=()=>Date.now()){const line=el('p',null,'notice active-reminder');line.hidden=true;line.setAttribute('role','status');let turn=0,last=null,at=0;
 const paint=(kind,r)=>{const text=reminderText(kind,r);line.textContent=text;line.hidden=!text};
 async function show(kind){const mine=++turn;if(!kind){line.hidden=true;return}if(last&&now()-at<60000)return paint(kind,last);const r=await read();if(r.state==='ok'){last=r;at=now()}if(mine===turn)paint(kind,r)}
 return {line,show,reset(){turn++;last=null;line.hidden=true}}}
// 收款設定改了哪一種：帳號（客人看得到的收款資料）、其他（開關、手續費），沒改是空字串。
const ACCOUNTS=['bank','cardless','cardless2','linepay'];
const same=(a={},b={})=>[...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].every(k=>String(a?.[k]??'').trim()===String(b?.[k]??'').trim());
export function paymentChange(before={},after={}){const changed=Object.keys(after).filter(k=>!same(before?.[k],after[k]));return !changed.length?'':changed.some(k=>ACCOUNTS.includes(k))?'account':'payment'}
