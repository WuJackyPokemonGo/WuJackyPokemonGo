// 「現在要處理」的資料：自助訂單清單（RPC，最新 200 筆）＋ orders 表裡還要動手的單。
// 總覽、訂單管理、分頁標題的件數都用這裡算出來的同一組 counts。只讀資料，不改 SQL、不改狀態。
import {actionKind} from './order-focus.mjs';
import {isSelfOrder} from './order-note.mjs';
const PAID=['paid_awaiting_purchase','ordered_from_supplier'],OPEN=['pending_review','awaiting_payment'];
const ACTION=['reported','to_deliver','awaiting_store','awaiting_contact','other'],WAITING=['awaiting','store_open','contacted'];
const KNOWN=['reported','to_deliver','awaiting_store','awaiting_contact','awaiting','store_open','contacted','completed','closed','auto_cancelled'];
const FIELDS='id,order_number,channel,status,customer_alias,customer_contact_private,customer_note,public_subtotal_twd,private_adjustments_twd,received_amount_twd,refund_amount_twd,received_at,created_at,updated_at';
const FILTER=`status.in.(${[...PAID,'arrived_for_check','refund_pending'].join(',')}),and(status.in.(${OPEN.join(',')}),received_amount_twd.gt.0)`;
const num=v=>Number(v||0);
// 伺服器的 counts 沒有「其他」這一類，用總數減掉已知的算出來。
export const serverCounts=c=>({...c,other:Math.max(0,num(c?.all)-KNOWN.reduce((n,k)=>n+num(c?.[k]),0))});
// orders 表包含手動訂單，所以待交付、收款待處理、退款中以它為準；讀不到時退回清單自己的數字。
export function actionCounts(list,rows){const c=serverCounts(list?.counts);if(!rows)return {...c,money:c.other,refund:(list?.orders||[]).filter(o=>o.status==='refund_pending').length};
 const n=f=>rows.filter(f).length;return {...c,to_deliver:n(o=>o.status==='arrived_for_check'),refund:n(o=>o.status==='refund_pending'),money:n(o=>PAID.includes(o.status)||OPEN.includes(o.status)&&num(o.received_amount_twd)>0)}}
// 只有明確的 null 才是沒寫；回傳裡少了這一欄就保持 undefined，讓清單去補讀，讀不到會寫讀取失敗。
const extra=r=>({customer_note:r.customer_note===null?'':r.customer_note,updated_at:r.updated_at,received_at:r.received_at});
const fromRow=(r,manual)=>({id:r.id,code:'#'+r.order_number,status:r.status,manual,self:isSelfOrder(r),total:num(r.public_subtotal_twd)+num(r.private_adjustments_twd),received:num(r.received_amount_twd),refunded:num(r.refund_amount_twd),created_at:r.created_at,contact:{line_name:r.customer_alias},...extra(r)});
export function createOpenOrders({client,rpc}){
 let last=null,turn=0;
 async function table(){const rows=[];for(let at=0;;at+=200){const {data,error}=await client.from('orders').select(FIELDS).or(FILTER).order('created_at',{ascending:false}).order('id').range(at,at+199);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<200)return rows}}
 async function read(){const mine=turn;try{const rows=await table();if(mine===turn)last=rows;return {rows,failed:false}}catch{return {rows:last,failed:true}}}
 return {clear(){turn++;last=null},
  // 每 3 分鐘的檢查：清單只抓「付款待確認」，加上要動手的單，件數規則和總覽相同。
  async poll(){const [list,{rows,failed}]=await Promise.all([rpc('list',{state:'reported'}),read()]);return {...list,counts:actionCounts(list,rows),failed}},
  async load(){const [list,{rows,failed}]=await Promise.all([rpc('list',{state:'all'}),read()]);
   let server=serverCounts(list.counts);const byId=new Map((list.orders||[]).map(o=>[o.id,o]));
   const got=k=>[...byId.values()].filter(o=>o.state===k).length,short=k=>Math.max(0,num(server[k])-got(k));
   // 清單只有最新 200 筆：哪一類有缺才補抓哪一類。退款中的單歸在 closed，只有真的缺退款單時才抓。
   const need=[...ACTION,...WAITING].filter(k=>short(k)>0);if(short('auto_cancelled')>0)need.push('auto_cancelled');if(short('closed')>0&&(rows||[]).some(r=>r.status==='refund_pending'&&!byId.has(r.id)))need.push('closed');
   const more=await Promise.all(need.map(k=>rpc('list',{state:k}).catch(()=>null)));
   for(const m of more)for(const o of m?.orders||[])byId.set(o.id,o);
   const sure={arrived_for_check:short('to_deliver')===0,refund_pending:short('closed')===0};
   for(const r of rows||[]){const o=byId.get(r.id);if(o)byId.set(r.id,{...o,...extra(r)});else byId.set(r.id,fromRow(r,sure[r.status]??short('other')===0))}
   const orders=[...byId.values()].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))),counts=actionCounts(list,rows);
   const shown=orders.filter(o=>actionKind(o)).length,total=['reported','to_deliver','awaiting_store','awaiting_contact','money','refund'].reduce((n,k)=>n+num(counts[k]),0);
   return {...list,orders,counts,failed,missing:{action:Math.max(0,total-shown),waiting:WAITING.reduce((n,k)=>n+short(k),0)}}}};
}
