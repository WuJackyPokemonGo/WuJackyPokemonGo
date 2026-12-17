// 會員名單（Jacky 12/10：只經營站內會員；手機上字要少、不被切掉）。
// 純資料整理，不碰畫面：摘要、排序、卡片兩行字。admin_members('list') 舊版沒有 paid_* 欄位時退回只看訂單數。
const DAY=86400000;
const mmdd=iso=>{if(!iso)return '';const d=new Date(new Date(iso).getTime()+8*3600000);return `${d.getUTCMonth()+1}/${d.getUTCDate()}`};
export const twd=n=>'NT$'+Number(n??0).toLocaleString('en-US');
export function memberSummary(rows=[]){const list=rows.filter(m=>!m.is_admin);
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
export const MEMBER_FIELDS=[['admin_nickname','備註名（只有你看得到）',50],['admin_note','備註（只有你看得到）',500],['line_name','LINE 名稱',100],['line_id','LINE ID',100],['fb_name','FB 名稱',100]];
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
