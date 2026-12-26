// 會員名單（Jacky 12/10：只經營站內會員；手機上字要少、不被切掉）。
// 純資料整理，不碰畫面：摘要、排序、卡片兩行字。admin_members('list') 舊版沒有 paid_* 欄位時退回只看訂單數。
const DAY=86400000;
const mmdd=iso=>{if(!iso)return '';const d=new Date(new Date(iso).getTime()+8*3600000);return `${d.getUTCMonth()+1}/${d.getUTCDate()}`};
export const twd=n=>'NT$'+Number(n??0).toLocaleString('en-US');
export function memberSummary(rows=[]){const list=rows.filter(m=>!m.is_admin&&(m.kind??'customer')==='customer');
 const bought=list.filter(m=>Number(m.paid_orders??0)>0).length,repeat=list.filter(m=>Number(m.paid_orders??0)>=2).length;
 return `${list.length} 位會員・成交過 ${bought} 位・回購 ${repeat} 位`}
export const SORTS={recent:'最近成交',total:'消費最多',joined:'新註冊'};
export function sortMembers(rows=[],mode='recent'){const t=v=>v?Date.parse(v):0,list=[...rows];
 const by={recent:(a,b)=>t(b.last_paid_at)-t(a.last_paid_at)||t(b.created_at)-t(a.created_at),
  total:(a,b)=>Number(b.paid_total??0)-Number(a.paid_total??0)||t(b.last_paid_at)-t(a.last_paid_at),
  joined:(a,b)=>t(b.created_at)-t(a.created_at)}[mode]??(()=>0);
 return list.sort(by)}
// 卡片：第一行名字＋金額，第二行一句話。字數刻意壓短，窄手機也一行放得下。
export function memberCard(m,now=Date.now()){const paid=Number(m.paid_orders??0),orders=Number(m.orders??0);
 const ago=m.last_paid_at?Math.max(0,Math.floor((now-Date.parse(m.last_paid_at))/DAY)):null;
 const line=paid?`${paid} 次・最後 ${mmdd(m.last_paid_at)}${ago==null?'':ago===0?'（今天）':ago===1?'（昨天）':`（${ago} 天前）`}`:orders?`未成交・${orders} 張單`:`還沒下單・${mmdd(m.created_at)} 註冊`;
 // 客人自己改了資料、Jacky 還沒按「知道了」（Jacky 12/11）：改名標「改名」並顯示改之前的名字，其他欄位標「改資料」。
 const changes=Array.isArray(m.unseen_changes)?m.unseen_changes:[],renamed=changes.find(c=>(c.before?.line_name??'')!==(c.after?.line_name??''));
 const tags=[renamed?'改名':changes.length?'改資料':null,m.suspended_at&&'停權',m.must_change_password&&'待改密碼',m.is_admin&&'管理員'].filter(Boolean);
 // 後台備註名（Jacky 12/11）優先；客人原本的名字放 original 小字顯示，避免認錯人。
 const own=m.line_name||m.email||'（未命名）',nick=String(m.admin_nickname??'').trim(),was=renamed?`原：${renamed.before?.line_name||'（空白）'}`:'';
 return {name:nick||own,original:nick?own+(was?`（${was}）`:''):was,amount:paid?twd(m.paid_total):'',line,tags}}
const FIELD_LABELS={line_name:'LINE 名稱',line_id:'LINE ID',fb_name:'FB'};
// 一筆修改紀錄 → 「LINE 名稱：舊 → 新」，只列有變的欄位。
export function changeLines(c){const out=[];for(const [k,label] of Object.entries(FIELD_LABELS)){const a=c?.before?.[k]??'',b=c?.after?.[k]??'';if(a!==b)out.push(`${label}：${a||'（空白）'} → ${b||'（空白）'}`)}return out}
// 後台編輯會員（Jacky 12/11）：只送改過的欄位；空白＝清掉（LINE 名稱除外）。長度跟資料庫限制一致。
export const MEMBER_FIELDS=[['admin_nickname','備註名（客人看不到，另一位管理員看得到）',50],['admin_note','備註（客人看不到，另一位管理員看得到）',500],['line_name','LINE 名稱',100],['line_id','LINE ID',100],['fb_name','FB 名稱',100]];
export function memberEditPayload(m,form){const out={};
 for(const [k,label,max] of MEMBER_FIELDS){const v=String(form[k]??'').trim(),was=String(m[k]??'').trim();
  if(k==='line_name'&&!v)throw new Error('LINE 名稱不能空白。');
  if([...v].length>max)throw new Error(`${label.replace(/（.*）/,'')}最多 ${max} 個字。`);
  if(v!==was)out[k]=v}
 return out}
// 會員名單自動讀取（會員中心 P0，12/17）：10 秒內重複切換不重讀，避免多餘的 Supabase 請求；按「重新整理」一定重讀。
export const MEMBER_FRESH_MS=10000;
// 讀取失敗的原因（給 Jacky 看的白話）；不顯示 SQL、Token 等內部細節。
export function memberError(e){const code=String(e?.code??''),msg=String(e?.message??e??'');
 if(e?.name==='TypeError'||/Failed to fetch|NetworkError|network|fetch failed|Load failed/i.test(msg))return '網路連線失敗，請確認網路後再試。';
 if(code==='42501'||/insufficient_privilege|permission denied/i.test(msg))return '這個帳號沒有讀取會員的權限，請重新登入管理員帳號。';
 if(/^PGRST30[0-9]$/.test(code)||/JWT|token/i.test(msg))return '登入已過期，請重新登入。';
 if(/timeout|timed out|57014/i.test(code+' '+msg))return '資料庫回應逾時，請稍後再試。';
 return (msg||'未知錯誤').replace(/\s+/g,' ').slice(0,80);}
// 會員中心 P1（12/17）：永久內部會員編號（只有 Jacky 本人的帳號讀得到，資料庫 owner_members 把關；另一位管理員拿不到資料）。
// numbers：owner_members('numbers').rows；null＝不是 Jacky 本人或資料庫尚未套用 → 名單照舊。
export function withOwnerInfo(rows=[],numbers=null){if(!numbers)return rows;const by=new Map(numbers.map(n=>[n.user_id,n]));
 return rows.map(m=>({...m,member_code:by.get(m.user_id)?.code??null,former_codes:by.get(m.user_id)?.former??[],kind:by.get(m.user_id)?.kind??(m.is_admin?'admin':'customer')}))}
// 正式客戶：分類是 customer（M 號）。有 Jacky 本人的分類資料時只看分類（第九階段：分類與管理權限分開，暫停權限不會變成客戶）；
// 沒有分類資料（另一位管理員、資料庫未套用）時照舊用 is_admin 排除管理員。不看名字或 Email 是否含 test。
export const isCustomer=m=>m?.kind?m.kind==='customer':!m?.is_admin;
// 編號搜尋（第九階段 A／T／M）：必須以 A、T 或 M 開頭（M18、m000018、A1、T2），避免把純數字的 LINE ID 當成編號；字首要相同。
export const isMemberNoQuery=q=>/^[atm]\d{1,7}$/i.test(String(q??'').trim());
export function memberNoMatches(code,q){const s=String(q??'').trim(),d=s.slice(1);return !!code&&/^\d+$/.test(d)&&code[0].toUpperCase()===s[0].toUpperCase()&&Number(code.slice(1))===Number(d)}
// 分類名稱（內部用）：A 管理員、T 測試帳號、M 正式會員。
export const KIND_LABEL={admin:'管理員（A）',test:'測試帳號（T）',customer:'正式會員（M）'};
export const memberDisplayName=m=>String(m?.admin_nickname??'').trim()||m?.line_name||m?.email||'（未命名）';
export const copyLine=(code,name)=>`${code}｜${name}`;
// 會員中心 P2（12/17）：聯絡管道與 LINE 對應（只有 Jacky 本人；資料庫 owner_roster 把關）。
export const CHANNELS=[['official_line','Official LINE','LINE'],['facebook','Facebook','FB'],['instagram','Instagram','IG'],['email','Email','Email'],['p8591','8591','8591'],['other','Other','Other'],['unconfirmed','尚未確認','']];
const CH=Object.fromEntries(CHANNELS.map(([k,label,short])=>[k,{label,short}]));
export const channelLabel=k=>CH[k]?.label??'尚未確認';
// 客戶備註格式（Jacky 12/17）：「✨ Contact via Official LINE ✨」＋下一行「LINE：小明」。尚未確認或沒有名稱就不產生。
export function contactNote(channel,handle){const c=CH[channel],h=String(handle??'').trim();if(!c||channel==='unconfirmed'||!h)return null;return `✨ Contact via ${c.label} ✨\n${c.short}：${h}`}
// 加到備註最前面，不覆蓋原內容；已經有同一段就不重複加。超過 500 字（資料庫上限）就不加。
export function prependNote(existing,block,max=500){const old=String(existing??'');if(!block)return old;if(old.includes(block))return old;const out=old.trim()?`${block}\n${old}`:block;
 if([...out].length>max)throw new Error(`加上聯絡方式後備註會超過 ${max} 字，請先精簡原本的備註。`);return out}
// LINE 好友自訂名稱建議：M000001｜小明（小明＝LINE 原始名稱，沒有就用會員名稱）。
// 官方 LINE 只用一個標籤（Jacky 第九階段決策）；只給正式會員，管理員與測試帳號不加。本輪不串 LINE API，由 Jacky 手動加。
export const LINE_TAG='已註冊會員';
export const lineFriendName=(code,m)=>code?copyLine(code,String(m?.line_original_name??'').trim()||memberDisplayName(m)):'';
export function withRoster(rows=[],roster=null){if(!roster)return rows;const by=new Map(roster.map(r=>[r.user_id,r]));return rows.map(m=>({...m,...(by.get(m.user_id)??{})}))}
export const FILTERS={all:'全部正式客戶',bought:'已消費',unbought:'未消費',repeat:'回購客戶',line_verified:'已確認 LINE 聯絡',unconfirmed:'尚未確認聯絡管道'};
export function filterMembers(rows=[],mode='all'){const paid=m=>Number(m.paid_orders??0);
 const f={all:()=>true,bought:m=>paid(m)>0,unbought:m=>paid(m)===0,repeat:m=>paid(m)>=2,
  line_verified:m=>m.primary_channel==='official_line'&&m.verify_status==='manual_verified',unconfirmed:m=>(m.primary_channel??'unconfirmed')==='unconfirmed'}[mode]??(()=>true);
 return rows.filter(f)}
// Jacky 本人多的排序：最近登入、最近動作（登入、下單、註冊取最晚）、完成訂單數。
export const OWNER_SORTS={login:'最近登入',action:'最近動作',count:'成交次數最多'};
const t_=v=>v?Date.parse(v):0;
export const lastAction=m=>Math.max(t_(m.last_sign_in_at),t_(m.last_order_at),t_(m.created_at));
export function sortMembersOwner(rows=[],mode='recent'){const by={login:(a,b)=>t_(b.last_sign_in_at)-t_(a.last_sign_in_at)||t_(b.created_at)-t_(a.created_at),
 action:(a,b)=>lastAction(b)-lastAction(a),count:(a,b)=>Number(b.paid_orders??0)-Number(a.paid_orders??0)||Number(b.paid_total??0)-Number(a.paid_total??0)}[mode];
 return by?[...rows].sort(by):sortMembers(rows,mode)}
export const isOrderCodeQuery=q=>/^WJ-\d{4}-[A-Z2-9]{4}$/i.test(String(q??'').trim());
// Jacky 本人的搜尋在瀏覽器比對（名單一次讀全部）：名字、Email、LINE ID、FB、備註名、備註、LINE 原始／自訂名稱、M 編號。
export function memberMatches(m,q){const s=String(q??'').trim().toLowerCase();if(!s)return true;
 // 像 a1234、m18 的字也可能是 LINE ID：編號或一般欄位任一相符就列出。
 if(isMemberNoQuery(s)&&memberNoMatches(m.member_code,s))return true;
 return [m.line_name,m.email,m.line_id,m.fb_name,m.admin_nickname,m.admin_note,m.line_original_name,m.line_custom_name,m.member_code].some(v=>String(v??'').toLowerCase().includes(s))}
// 會員中心 P3（12/17）：客戶總覽與最近動態（只有 Jacky 本人；資料庫 owner_overview 把關）。
export const ACTIVITY_TYPES=[['register','註冊'],['login','登入網站（最近一次）'],['order_created','建立訂單'],['payment_reported','回報付款'],['payment_confirmed','確認收款'],['cancelled','取消訂單'],['completed','完成交易'],['profile_changed','修改會員資料']];
const ACT=Object.fromEntries(ACTIVITY_TYPES);
export const activityLabel=(t,ref)=>t==='profile_changed'?(ref==='owner'?'後台修改會員資料':'客人修改會員資料'):ACT[t]??t;
const tpe=(v,o)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',hour12:false,...o}).format(new Date(v));
export const taipeiDay=v=>tpe(v,{year:'numeric',month:'2-digit',day:'2-digit'});
export const taipeiClock=v=>tpe(v,{hour:'2-digit',minute:'2-digit'}).replace(/^24/,'00');
// 一行一筆：「14:32　M000018　登入網站（最近一次）　WJ-1217-ABCD」。沒有編號（例如內部帳號）就用名字。
export function activityLine(r){const who=r.code||r.name||'（未命名）';const ref=r.ref&&r.type!=='profile_changed'?'　'+r.ref:'';return `${taipeiClock(r.at)}　${who}　${activityLabel(r.type,r.ref)}${ref}`}
// 依台北日期分組（由新到舊），日期當標題。
export function groupByDay(rows=[]){const out=[];for(const r of rows){const d=taipeiDay(r.at);if(out.at(-1)?.day!==d)out.push({day:d,rows:[]});out.at(-1).rows.push(r)}return out}
// 台北日期（YYYY-MM-DD）→ 當天 00:00 到隔天 00:00 的時間範圍。
export function taipeiDayRange(day){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(day??'')))return null;const since=new Date(`${day}T00:00:00+08:00`);if(isNaN(since))return null;return {since:since.toISOString(),before:new Date(since.getTime()+864e5).toISOString()}}
// 總覽數字：先放每天看的，再放累積的；回購率＝回購客戶÷已消費客戶。
export function overviewTiles(s){if(!s)return [];const n=k=>Number(s[k]??0);const pct=s.repeat_rate==null?'—':`${Math.round(Number(s.repeat_rate)*1000)/10}%`;
 return [['今日新增會員',n('joined_today')],['今日登入',n('logins_today')],['7 天內活躍',n('active_7d')],['30 天內活躍',n('active_30d')],['正式會員',n('members')],['已消費',n('bought')],['未消費',n('unbought')],['回購客戶',n('repeat')],['回購率',pct],['累積營收',twd(n('revenue'))],['內部帳號（不計入）',n('internal')]].map(([label,value])=>({label,value:String(value)}))}
export const OVERVIEW_FRESH_MS=60000;
