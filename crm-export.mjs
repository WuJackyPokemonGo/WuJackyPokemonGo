// CRM 匯出 CSV（C6）。只匯出整理後的分類與數字，不匯出聯絡帳號。
// ・勿發廣告：預設排除；選「包含並標示」時保留，並在「勿發廣告」欄寫「是」。
// ・敏感資料：所有文字欄位都再遮一次——帳號／密碼（含另起一行、短英文、純數字）、電話、e-mail、連結、
//   LINE ID、銀行帳號。聯絡管道只寫平台名稱（例如 Threads → LINE），不寫帳號。
// ・以 ' 開頭避免試算表把 = + - @ 開頭的內容當公式。
import {maskText} from './crm-threads-import.mjs';
import {CASE_STATUS} from './crm-cases.mjs';
import {TASK_KINDS} from './crm-cases.mjs';

export function maskSensitive(s){
 let t=maskText(String(s??''));
 return t
  .replace(/(?:\+?886[-\s]?|0)9\d{2}[-\s]?\d{3}[-\s]?\d{3}/g,'[電話]')
  .replace(/\(?0\d{1,2}\)?[-\s]?\d{3,4}[-\s]?\d{4}/g,'[電話]')
  .replace(/(line\s*id|賴|line)\s*[:：@]?\s*@?[A-Za-z0-9._-]{3,}/gi,'$1 [遮蔽]')
  // 5 位數以上的數字（帳號、電話、驗證碼）；年份、日期、價格保留
  .replace(/(?<![\d/-])\d{5,}(?![\d/])/g,'[數字遮蔽]');
}
const cell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const day=v=>v?new Date(v).toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'}):'';
export const CRM_CSV_HEAD=['客人','聯絡管道','勿發廣告','分類','成交次數','累計金額','最後成交','成交建議待確認','進行中案件','等貨','教學／售後待辦','常問商品','最近詢價','摘要'];

// rows：crmRows 的結果（每列的 roster 是客人名單那位客人，用來讀勿發廣告；次數與金額和客人名單一致）
export function crmCsv(rows,{includeDoNotMarket=false}={}){
 const dnm=r=>!!r.roster?.doNotMarket;
 const kept=rows.filter(r=>includeDoNotMarket||!dnm(r));
 const out=kept.map(r=>{const f=r.features??{};
  const tags=[f.regular&&'熟客',f.highValue&&'高單價',f.budget&&'高預算',f.lapsed&&'久未成交',f.noDeal&&'有詢價、尚無成交',f.abandoned&&'有棄單',(f.waiting??[]).length&&'等貨'].filter(Boolean);
  return [r.display_name,f.channel??'',dnm(r)?'是':'',tags.join('、'),f.dealCount??0,f.total??0,f.lastDealAt?String(f.lastDealAt).slice(0,10):'',f.review??0,
   (f.openCases??[]).map(c=>(CASE_STATUS[c.status]??c.status)+((c.items??[])[0]?' '+c.items[0]:'')).join('、'),
   (f.waiting??[]).map(w=>w.item_text||'（未寫品項）').join('、'),(f.openTasks??[]).map(t=>TASK_KINDS[t.kind]??t.kind).join('、'),
   (f.frequent??[]).slice(0,5).map(x=>x.term).join('、'),day(f.lastInquiryAt),r.narrative||r.summary||''].map((v,i)=>i===0||i===1||i===2||i===4||i===5||i===6||i===7||i===12?v:maskSensitive(v))});
 // 客人名稱也可能是電話或帳號，一樣遮
 for(const row of out)row[0]=maskSensitive(row[0]);
 return {csv:'﻿'+[CRM_CSV_HEAD,...out].map(r=>r.map(cell).join(',')).join('\r\n'),count:kept.length,excluded:rows.length-kept.length};
}
