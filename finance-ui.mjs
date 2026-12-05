import {funnelSteps,overviewTiles,topRows,sourceRows,emptyTermRows} from './analytics-report.mjs';
import {integer,decimal,date,taipeiTimestamp,purchasePayload,CHANNELS}from'./operations-service.mjs';
import {reportWorkbook}from'./excel-export.mjs';
const $=id=>document.getElementById(id),money=v=>v==null?'待確認':'NT$ '+Number(v).toLocaleString('zh-TW',{maximumFractionDigits:2}),when=v=>v?new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'日期未記錄（請核對）';
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function btn(text,action){const b=el('button',text,'alt');b.type='button';b.onclick=action;return b}
const checked=r=>{if(r.error)throw r.error;return r.data};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
// Report summary, sales first. Cost and profit sit in a folded section; the profit is only shown when every cost is known.
export function reportView(r){const s=r?.summary||{},nt=v=>'NT$ '+Number(v||0).toLocaleString('en-US'),orders=(r?.channels||[]).reduce((n,c)=>n+Number(c.orders||0),0);
 const unknown=Number(s.unknown_cost_rows||0)>0||s.estimated_profit_twd==null;
 return {main:[{label:'銷售額（已完成交付）',value:nt(s.sales_twd)},{label:'已完成訂單',value:`${orders} 筆`},{label:'實際收款',value:nt(s.receipts_twd)},{label:'目前尚待收款',value:nt(s.outstanding_twd)}],
  costNote:unknown?'成本與利潤（成本未填，不計算利潤）':'成本與利潤',
  more:[['抵減營收退款','sales_refunds_twd'],['實際退款','cash_refunds_twd'],['收退款淨額','net_receipts_twd'],['平台手續費','fees_twd'],['營運費用','expenses_twd'],...(unknown?[]:[['淨銷貨成本','net_cogs_twd'],['其他訂單成本','other_cost_twd'],['估算淨利','estimated_profit_twd'],['目前庫存估值（已知部分）','stock_value_twd']])]}}
export function initFinanceUI({client,run,notify,operations,getProducts}){
 let epoch=0,report=null,settings=null,jobStatus=null,submitForm=null;
 const query=(action,payload={})=>client.rpc('admin_business_query',{p_action:action,p_payload:payload}).then(checked);
 const jobs=(action,payload={})=>client.rpc('admin_job_control',{p_action:action,p_payload:payload}).then(checked);
 const mutate=(action,payload,message)=>operations.perform(action,payload,message);
 function openForm(title,fields,submit){$('financeActionTitle').textContent=title;const form=$('financeActionForm');form.replaceChildren();for(const f of fields){const label=el('label',f.label),c=document.createElement(f.options?'select':f.type==='textarea'?'textarea':'input');c.name=f.key;if(f.options){for(const[value,text]of f.options){const o=el('option',text);o.value=value;c.append(o)}}else if(f.type!=='textarea')c.type=f.type??'text';for(const p of ['min','max','step','minLength','maxLength'])if(f[p]!=null)c[p]=f[p];c.required=Boolean(f.required);if(f.type==='checkbox'){c.value='true';c.checked=f.value===true;label.className='check-label';label.replaceChildren(c,document.createTextNode(f.label))}else{c.value=f.value??'';label.append(c)}if(f.note)label.append(el('small',f.note,'muted'));form.append(label)}const confirm=el('button','確認儲存');confirm.type='submit';form.append(confirm);submitForm=submit;$('financeActionDialog').showModal()}
 const reason={key:'reason',label:'處理原因／說明',required:true,minLength:3,maxLength:500};
 const factual={key:'confirm_fact',label:'我已核對實際金額、時間與交易參考，確認只記錄已發生的交易。',type:'checkbox',required:true};
 $('financeActionForm').onsubmit=e=>{e.preventDefault();run(async()=>{const version=epoch,v=Object.fromEntries(new FormData($('financeActionForm')));await submitForm(v);if(version===epoch)$('financeActionDialog').close()})};
 async function extendOrder(o,body,actions){const version=epoch,payments=await operations.service.payments(o.id);if(version!==epoch)return;
  body.append(el('h3','逐筆收退款紀錄'));if(!payments.length)body.append(el('p','尚未記錄實際收退款。','muted'));
  for(const p of payments){const row=el('article',null,'product');row.append(el('strong',`${p.kind==='receipt'?'收款':'退款'} ${money(p.amount_twd)}${p.voided_at?'（已作廢）':''}`),el('p',when(p.occurred_at)+'｜'+(p.reference_private||'交易參考未記錄'),'order-detail-line'));if(p.reason)row.append(el('small',p.reason));if(p.kind==='refund')row.append(el('small',p.affects_revenue===null?'營收分類待確認':p.affects_revenue?'抵減已認列營收':'退回預收／溢收款，不抵減營收'));if(!p.voided_at)row.append(btn('更正誤記（作廢此筆）',()=>openForm('更正誤記：'+money(p.amount_twd),[reason,{...factual,label:'這筆是登錄錯誤，確認作廢紀錄；實際退款請使用「記錄退款」。'}],v=>mutate('void_payment',{id:o.id,expected_updated_at:o.updated_at,payment_id:p.id,reason:v.reason},'誤記已作廢，原始紀錄仍保留。'))));body.append(row)}
  const due=Math.max(0,o.public_subtotal_twd+o.private_adjustments_twd-o.received_amount_twd+o.refund_amount_twd);body.append(el('p',`目前尚待收款：${money(due)}；累計實收 ${money(o.received_amount_twd)}，累計實退 ${money(o.refund_amount_twd)}。`,'notice'));
  if(['awaiting_payment','paid_awaiting_purchase','ordered_from_supplier','arrived_for_check'].includes(o.status))actions.append(btn('記錄一筆收款',()=>openForm('記錄實際收款',[{key:'amount_twd',label:'這一次實際收到的金額（NT$）',type:'number',min:1,max:2147483647,step:1,required:true},{key:'occurred_at',label:'實際收款日期時間（台灣）',type:'datetime-local',required:true},{key:'reference_private',label:'這一筆的交易參考',required:true,maxLength:500},{key:'allow_overpayment',label:'若此筆超過應收額，我確認金額為實際溢收款。',type:'checkbox'},reason,factual],v=>mutate('record_payment',{id:o.id,expected_updated_at:o.updated_at,kind:'receipt',amount_twd:integer(v.amount_twd,'實收金額',{min:1}),occurred_at:taipeiTimestamp(v.occurred_at),reference_private:v.reference_private.trim(),allow_overpayment:v.allow_overpayment==='true',reason:v.reason},'這一筆收款已記錄；可繼續記錄下一筆。'))));
  if(['refund_pending','refunded'].includes(o.status)){const receipts=payments.filter(p=>p.kind==='receipt'&&!p.voided_at).map(p=>[p.id,`${when(p.occurred_at)}｜${p.reference_private||'舊收款'}｜尚可退 ${money(p.amount_twd-payments.filter(r=>r.receipt_id===p.id&&!r.voided_at).reduce((n,r)=>n+r.amount_twd,0))}`]);actions.append(btn('記錄一筆退款',()=>openForm('記錄實際退款',[{key:'receipt_id',label:'對應的原收款',required:true,options:[['','請選擇原收款'],...receipts]},{key:'amount_twd',label:'這一次實際退還的金額（NT$）',type:'number',min:1,max:2147483647,step:1,required:true},{key:'occurred_at',label:'實際退款日期時間（台灣）',type:'datetime-local',required:true},{key:'reference_private',label:'這一筆退款的交易參考',required:true,maxLength:500},{key:'affects_revenue',label:'這筆退款的性質',required:true,options:[['','請確認退款性質'],...(o.completed_at?[['true','退貨／折讓：抵減已認列營收']]:[]),['false',o.completed_at?'退回溢收款：不抵減營收':'取消預收款：尚未認列營收']]},reason,factual],v=>mutate('record_payment',{id:o.id,expected_updated_at:o.updated_at,kind:'refund',receipt_id:v.receipt_id,amount_twd:integer(v.amount_twd,'實退金額',{min:1}),occurred_at:taipeiTimestamp(v.occurred_at),reference_private:v.reference_private.trim(),affects_revenue:v.affects_revenue==='true',reason:v.reason},'這一筆退款已記錄；庫存未自動增加。'))))}
  if(o.status==='refund_pending'&&o.refund_amount_twd===0&&o.refund_resume_status)actions.append(btn('撤回退款流程',()=>openForm('撤回尚未實退的退款流程',[reason],v=>mutate('cancel_refund',{id:o.id,expected_updated_at:o.updated_at,reason:v.reason},'退款流程已撤回，回到先前處理狀態。'))));
  actions.append(btn('更正平台費／其他成本',()=>openForm('更正訂單費用',[{key:'fee_twd',label:'確認後的平台手續費（NT$）',type:'number',min:0,max:2147483647,step:1,value:o.fee_twd,required:true},{key:'other_cost_twd',label:'確認後的其他成本（NT$）',type:'number',min:0,max:2147483647,step:1,value:o.other_cost_twd,required:true},reason],v=>mutate('correct_order_costs',{id:o.id,expected_updated_at:o.updated_at,fee_twd:integer(v.fee_twd,'手續費'),other_cost_twd:integer(v.other_cost_twd,'其他成本'),reason:v.reason},'費用已更正，原值保留在處理紀錄。'))));
 }
 function extendPurchase(p,row){if(p.cancelled_at){row.append(el('p','取消原因：'+p.cancellation_reason,'muted'));return}if(p.received_at)return;const actions=el('div',null,'actions');actions.append(btn('編輯未到貨採購',()=>openForm('編輯採購',[{key:'purchased_at',label:'實際採購日期',type:'date',value:p.purchased_at,required:true},{key:'quantity',label:'採購數量',type:'number',min:1,max:2147483647,step:1,value:p.quantity,required:true},{key:'unit_cost_twd',label:'單位成本（NT$）',type:'number',min:0,max:9999999999.99,step:.01,value:p.unit_cost_twd,required:true},{key:'extra_cost_twd',label:'其他採購費用（NT$）',type:'number',min:0,max:9999999999.99,step:.01,value:p.extra_cost_twd,required:true},{key:'supplier_name',label:'供應商',maxLength:120,value:p.supplier_name},{key:'source_url',label:'訂購參考',maxLength:1000,value:p.source_url},{key:'notes_private',label:'內部備註',type:'textarea',maxLength:2000,value:p.notes_private},reason],v=>mutate('edit_purchase',{...purchasePayload({...v,product_id:p.product_id}),id:p.id,expected_updated_at:p.updated_at,reason:v.reason},'採購已更新，庫存尚未增加。'))),btn('取消未到貨採購',()=>openForm('取消未到貨採購',[reason],v=>mutate('cancel_purchase',{id:p.id,expected_updated_at:p.updated_at,reason:v.reason},'採購已取消，原紀錄保留。'))));row.append(actions)}
 function openCost(p){const current=p.inventory_valuations?.unit_cost_twd;openForm('確認庫存成本：'+p.name_zh,[{key:'unit_cost_twd',label:'目前在庫每件平均成本（NT$）',type:'number',min:0,max:9999999999.99,step:.01,required:true,value:current==null?'':Number(current).toFixed(2),note:`目前在庫 ${p.inventory_balances?.quantity_on_hand??0} 件。這會更正目前庫存估值，已建立訂單的成本快照維持原紀錄。`},reason],v=>mutate('set_inventory_cost',{product_id:p.id,unit_cost_twd:decimal(v.unit_cost_twd,'庫存成本'),reason:v.reason},'庫存成本已確認，後續到貨會依加權平均重算。'))}
 function table(headers,rows){const wrap=el('div',null,'table-scroll'),t=el('table'),head=el('thead'),h=el('tr');headers.forEach(x=>h.append(el('th',x)));head.append(h);t.append(head);const body=el('tbody');for(const r of rows){const tr=el('tr');r.forEach(v=>{const cell=el('td');cell.append(v instanceof Node?v:String(v??''));tr.append(cell)});body.append(tr)}t.append(body);wrap.append(t);return wrap}
 async function loadReport(){const version=epoch,from=date($('reportFrom').value),to=date($('reportTo').value);const r=await query('report',{from,to});if(version!==epoch)return;report=r;const box=$('reportSummary');box.replaceChildren();const s=r.summary;const view=reportView(r);for(const m of view.main){const card=el('div',null,'metric report-sales');card.append(el('small',m.label),el('strong',m.value));box.append(card)}
  const more=el('details',null,'report-more');more.append(el('summary',view.costNote));const grid=el('div',null,'metrics');for(const[label,key]of view.more){const card=el('div',null,'metric');card.append(el('small',label),el('strong',money(s[key])));grid.append(card)}more.append(grid);box.parentElement.querySelectorAll(':scope > .report-more').forEach(d=>d.remove());box.after(more);
  $('reportWarnings').textContent=`成本未確認 ${s.unknown_cost_rows} 筆；退款營收分類未確認 ${s.unclassified_refunds} 筆；未記錄日期的舊收退款 ${s.undated_payment_entries} 筆；庫存成本未確認 ${s.unknown_stock_products} 件。庫存對帳差異 ${s.inventory_mismatches} 件，收退款對帳差異 ${s.payment_mismatches} 筆。`;
  $('reportDetails').replaceChildren(el('h3','通路已完成銷售'),table(['通路','已完成訂單','認列營收','平台費'],r.channels.map(c=>[CHANNELS[c.channel],c.orders,money(c.sales_twd),money(c.fees_twd)])),el('h3','商品銷售排行'),table(['商品','銷售件數','商品收入'],r.products.map(p=>[p.name,p.quantity,money(p.sales_twd)])),el('h3','每日金額'),table(['台灣日期','認列營收','實收','實退','營運費用'],r.daily.map(d=>[d.date,money(d.sales_twd),money(d.receipts_twd),money(d.refunds_twd),money(d.expenses_twd)])));
  const tasks=r.tasks;$('businessTasks').textContent=`待確認 ${tasks.pending_review} 筆 · 待付款 ${tasks.awaiting_payment} 筆 · 已收待叫貨 ${tasks.paid_waiting} 筆 · 到貨待驗 ${tasks.arrived_for_check} 筆 · 退款處理 ${tasks.refund_pending} 筆 · 低庫存 ${tasks.low_stock} 件`;
  await loadExpenses();sync();
 }
 function renderTrafficChart(daily,from,to){
  const byDay=new Map(daily.map(row=>[row.day,row]));
  const series=[
   {key:'page_views',name:'庫存網站',color:'#1d4ed8'},
   {key:'background_page_views',name:'背景圖鑑',color:'#047857'}
  ];
  const rows=[];
  for(let time=Date.parse(from);time<=Date.parse(to);time+=86400000){
   const day=new Date(time).toISOString().slice(0,10);
   rows.push({day,...byDay.get(day)});
  }
  const value=(row,key)=>Number(row[key])||0;
  const peak=Math.max(0,...rows.flatMap(row=>series.map(({key})=>value(row,key))));
  const chart=$('analyticsChart');chart.replaceChildren();
  if(!peak){chart.append(el('p','這段期間沒有已記錄的網站瀏覽。','muted'));return}
  const limit=Math.ceil(peak/4)*4;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 640 280');svg.setAttribute('role','img');
  svg.setAttribute('aria-label','庫存網站與背景圖鑑每日瀏覽次數折線圖');
  const draw=(tag,attrs,text)=>{
   const n=document.createElementNS(svg.namespaceURI,tag);
   for(const [key,val] of Object.entries(attrs))n.setAttribute(key,val);
   if(text!=null)n.textContent=text;
   svg.append(n);
  };
  const x=i=>rows.length===1?336:60+i*552/(rows.length-1);
  const y=n=>236-n*210/limit;
  for(let n=0;n<=limit;n+=limit/4){
   draw('line',{x1:60,x2:612,y1:y(n),y2:y(n),stroke:'#cbd5e1'});
   draw('text',{x:51,y:y(n)+5,'text-anchor':'end',fill:'#334155'},n);
  }
  const ticks=new Set([0,Math.floor((rows.length-1)/2),rows.length-1]);
  for(const i of ticks)draw('text',{x:x(i),y:264,'text-anchor':'middle',fill:'#334155'},rows[i].day.slice(5));
  const legend=el('p',null,'traffic-legend');
  for(const {key,name,color} of series){
   const label=el('span',name);label.style.color=color;legend.append(label);
   const points=rows.map((row,i)=>[x(i),y(value(row,key))]);
   if(points.length>1)draw('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:color,'stroke-width':3,'stroke-linejoin':'round'});
   for(const [cx,cy] of points)draw('circle',{cx,cy,r:points.length>45?0:3,fill:color});
  }
  const details=el('details');details.append(el('summary','查看每日數字'),table(['台灣日期',...series.map(s=>s.name)],rows.map(row=>[row.day,...series.map(s=>value(row,s.key))])));
  chart.append(legend,svg,details);
 }
 async function loadAnalytics(){
  const version=epoch,from=date($('analyticsFrom').value),to=date($('analyticsTo').value);
  $('analyticsChart').replaceChildren();$('analyticsSummary').textContent='正在載入網站統計…';
  const a=checked(await client.rpc('admin_analytics_report',{p_from:from,p_to:to}));
  if(version!==epoch)return;
  const events=a.events??{};renderTrafficChart(a.daily??[],from,to);
  const tiles=el('div',null,'stat-tiles');for(const t of overviewTiles(a)){const box=el('div',null,'stat-tile');box.append(el('span',t.label),el('strong',t.value.toLocaleString('zh-TW')));tiles.append(box)}
  const bgLink=p=>{const link=el('a',p.background_id);link.href='backgrounds.html?background='+encodeURIComponent(p.background_id);return link};
  const funnel=table(['步驟','次數','與上一步比'],funnelSteps(events).map(s=>[s.label,String(s.count),s.rate===null?'—':s.rate+'%']));
  $('analyticsSummary').replaceChildren(tiles,el('h3','熱門前五'),el('div',null,'top-five'),el('h3','背景 → 詢價路徑'),funnel,el('h3','搜不到的關鍵字（前 20）'),(()=>{const rows=emptyTermRows(a);return rows.length?table(['關鍵字','網站','次數'],rows.map(r=>[r.term,r.site,String(r.searches)])):el('p','期間內沒有搜不到的紀錄。','muted')})(),el('h3','訪客來源'),(()=>{const rows=sourceRows(a);return rows.length?table(['來源','到背景圖鑑','到庫存網站','合計'],rows.map(r=>[r.label,String(r.atlas),String(r.store),String(r.total)])):el('p','尚無來源紀錄。貼文連結加上 ?src=threads 等標記即可分開統計。','muted')})(),el('p','各步驟為期間內的次數加總，不追蹤個人；「與上一步比」僅供參考。路徑自本次更新後開始累計。','muted'));
  const top=$('analyticsSummary').querySelector('.top-five');top.append(table(['點閱次數','庫存商品'],topRows(a.popular).map(p=>[p.views,p.name||'已封存商品'])),table(['點閱次數','背景圖鑑'],topRows(a.backgrounds).map(p=>[p.views,bgLink(p)])));
  const details=el('details');details.append(el('summary','完整點閱明細'),el('p',`庫存網站瀏覽 ${events.page_view??0} 次 · 每日匿名工作階段合計 ${a.sessions??0} · 商品瀏覽 ${events.product_view??0} 次 · 搜尋無結果 ${events.search_empty??0} 次 · 加入清單 ${events.cart_add??0} 次 · 移除 ${events.cart_remove??0} 次 · 成功複製詢價 ${events.inquiry_copy??0} 次 · 點官方 LINE ${events.line_click??0} 次`),el('p',`背景圖鑑瀏覽 ${events.background_page_view??0} 次 · 背景詳情瀏覽 ${events.background_view??0} 次`),table(['點閱次數','庫存商品'],(a.popular??[]).map(p=>[p.views,p.name||'已封存商品'])),table(['點閱次數','背景圖鑑編號'],(a.backgrounds??[]).map(p=>[p.views,bgLink(p)])));
  $('analyticsDetails').replaceChildren(details,el('p','匿名工作階段是每日估算值；複製詢價或點 LINE 不代表已傳送訊息或成立訂單。僅保留最近 30 天資料。','muted'));if(a.daily_cap_reached)$('analyticsSummary').append(el('p','部分日期達到統計上限，數字可能低於實際次數。','notice'));
 }
 async function loadExpenses(){const version=epoch,rows=[];for(let offset=0;offset<2000;offset+=200){const batch=checked(await client.from('expenses').select('*').gte('spent_at',$('reportFrom').value).lte('spent_at',$('reportTo').value).order('spent_at',{ascending:false}).order('id').range(offset,offset+199));rows.push(...batch);if(batch.length<200)break}if(version!==epoch)return;$('expenseList').replaceChildren();if(rows.length===2000)$('expenseList').append(el('p','畫面顯示最多 2,000 筆，完整資料可匯出 Excel。','notice'));for(const e of rows){const row=el('article',null,'product');row.append(el('strong',`${e.spent_at}｜${e.category}｜${money(e.amount_twd)}${e.voided_at?'（已作廢）':''}`),el('p',e.note_private||'','order-detail-line'));if(!e.voided_at)row.append(btn('更正誤記（作廢）',()=>openForm('作廢費用紀錄',[reason],async v=>{await mutate('void_expense',{id:e.id,reason:v.reason},'費用誤記已作廢。');await loadReport()})));$('expenseList').append(row)}}
 $('addExpense').onclick=()=>openForm('新增實際費用',[{key:'spent_at',label:'實際支出日期',type:'date',required:true},{key:'category',label:'費用類別',required:true,maxLength:60},{key:'amount_twd',label:'實際支出金額（NT$）',type:'number',min:0,max:9999999999.99,step:.01,required:true},{key:'channel',label:'相關通路（可不指定）',options:[['','不指定'],...Object.entries(CHANNELS)]},{key:'note_private',label:'內部備註',type:'textarea',maxLength:2000},reason],async v=>{await mutate('create_expense',{spent_at:date(v.spent_at),category:v.category.trim(),amount_twd:decimal(v.amount_twd,'費用'),channel:v.channel||null,note_private:v.note_private,reason:v.reason},'實際費用已記錄。');await loadReport()});
 $('analyticsForm').onsubmit=e=>{e.preventDefault();run(loadAnalytics)};
 $('tabAnalytics').onclick=()=>run(async()=>{operations.showView('analytics');await loadAnalytics()});
 $('reportForm').onsubmit=e=>{e.preventDefault();run(loadReport)};$('tabReports').onclick=()=>run(async()=>{operations.showView('reports');await loadReport()});
 $('exportExcel').onclick=()=>run(async()=>{if(!report)return;const version=epoch,document=checked(await client.rpc('admin_backup_document'));if(version!==epoch)return;const blob=reportWorkbook(report,document),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`wu-jacky-report-${report.from}-${report.to}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);notify('Excel 已產生，含私人訂單、成本與收退款明細，請保存到自己的裝置。')});
 function renderFee(){const channel=$('feeRuleChannel').value,r=settings?.fee_rules?.[channel];$('feeRulePercent').value=r?(r.basis_points/100).toString():'';$('feeRuleFixed').value=r?r.fixed_twd:'';$('feeRuleRounding').value=r?.rounding??'round';$('feeRuleEnabled').checked=r?.enabled??false;$('feeRulesStatus').textContent=r?'這個通路已設定費率，可在訂單中選擇自動計算。':'這個通路尚未設定費率；訂單須手動填寫實際手續費。'}
 async function loadSettings(){const version=epoch,[s,j]=await Promise.all([query('settings'),jobs('status')]);if(version!==epoch)return;settings=s;jobStatus=j;renderFee();const c=j.config??{};$('jobBackupEnabled').checked=Boolean(c.backup_enabled);$('jobAnalyticsEnabled').checked=Boolean(c.analytics_enabled);$('jobDiscordEnabled').checked=Boolean(c.discord_enabled);$('jobBackupHour').value=c.backup_hour??3;$('jobReportHour').value=c.report_hour??9;$('webhookStatus').textContent=j.webhook_configured?'通知端點已設定，網址與密鑰不會回傳顯示。':'尚未設定 Discord 通知端點。';$('jobStatusList').replaceChildren(el('p',`待傳通知 ${j.pending_notifications} 筆，需處理的傳送失敗 ${j.failed_notifications} 筆。`));for(const b of j.backups??[]){const row=el('article',null,'product');row.append(el('strong',`${b.day} · ${{pending:'等待處理',running:'備份中',completed:'含圖備份完成',failed:'備份失敗'}[b.state]??b.state}`),el('p',`圖片進度 ${b.cursor} / ${b.objects}${b.completed_at?' · '+when(b.completed_at):''}${b.error_code?' · '+b.error_code:''}`));if(b.state==='failed')row.append(btn('排入重試',()=>run(async()=>{await jobs('retry_backup',{id:b.id});await loadSettings();notify('備份已排入下一輪排程，通常會在 15 分鐘內接續。')})));$('jobStatusList').append(row)}}
 $('tabSettings').onclick=()=>run(async()=>{operations.showView('settings');await loadSettings()});$('reloadJobStatus').onclick=()=>run(loadSettings);$('feeRuleChannel').onchange=renderFee;
 $('feeRuleForm').onsubmit=e=>{e.preventDefault();run(async()=>{const raw=$('feeRulePercent').value;if(!/^\d+(?:\.\d{1,2})?$/.test(raw)||Number(raw)>100)throw Error('費率請填 0～100，最多兩位小數。');await query('save_fee_rule',{channel:$('feeRuleChannel').value,expected_updated_at:settings?.fee_rules_updated_at??null,rule:{enabled:$('feeRuleEnabled').checked,basis_points:Math.round(Number(raw)*100),fixed_twd:integer($('feeRuleFixed').value,'固定手續費'),rounding:$('feeRuleRounding').value}});await loadSettings();notify('費率已儲存；既有訂單費用保持其歷史紀錄。')})};
 $('deleteFeeRule').onclick=()=>run(async()=>{await query('save_fee_rule',{channel:$('feeRuleChannel').value,expected_updated_at:settings?.fee_rules_updated_at??null,rule:null});await loadSettings();notify('已移除此通路的自動費率，之後請手動填寫。')});
 $('jobSettingsForm').onsubmit=e=>{e.preventDefault();run(async()=>{const webhook=$('discordWebhook').value.trim(),payload={expected_updated_at:jobStatus?.updated_at??null,config:{backup_enabled:$('jobBackupEnabled').checked,analytics_enabled:$('jobAnalyticsEnabled').checked,discord_enabled:$('jobDiscordEnabled').checked,backup_hour:integer($('jobBackupHour').value,'備份時間'),report_hour:integer($('jobReportHour').value,'日報時間')}};if(webhook)payload.webhook=webhook;$('discordWebhook').value='';await jobs('save',payload);await loadSettings();notify('排程設定已儲存；Discord 只在你啟用通知後使用指定端點。')})};
 $('quoteOrderFee').onclick=()=>run(async()=>{const form=$('orderForm'),items=[...$('orderItemRows').children].map(r=>Object.fromEntries([...r.querySelectorAll('[data-field]')].map(c=>[c.dataset.field,c.value])));let total=0n;for(const i of items)total+=BigInt(integer(i.quantity,'數量',{min:1}))*BigInt(integer(i.sale_unit_price_twd,'售價'));total+=BigInt(form.elements.private_adjustments_twd.value||0);if(total<0n||total>2147483647n)throw Error('調整後金額超出範圍。');const quote=await query('fee_quote',{channel:form.elements.channel.value,subtotal:Number(total)});form.elements.fee_twd.value=quote.fee_twd;form.elements.fee_mode.value='auto';form.elements.fee_rule_version.value=quote.version;notify('已依你設定的費率計算；儲存時會再次核對費率版本。')});
 $('orderForm').elements.fee_twd.addEventListener('input',()=>{$('orderForm').elements.fee_mode.value='manual';$('orderForm').elements.fee_rule_version.value=''});
 $('orderForm').addEventListener('input',event=>{const form=$('orderForm'),control=event.target;if(form.elements.fee_mode.value==='auto'&&(['channel','private_adjustments_twd'].includes(control.name)||['quantity','sale_unit_price_twd'].includes(control.dataset.field))){form.elements.fee_mode.value='manual';form.elements.fee_rule_version.value='';form.elements.fee_twd.value='';notify('訂單金額或通路已變更，請重新計算或填寫確認後的手續費。')}});
 for(const[k,v]of Object.entries(CHANNELS)){const o=el('option',v);o.value=k;$('feeRuleChannel').append(o)}
 $('analyticsTo').value=today();
 $('analyticsFrom').value=new Date(Date.parse(today())-29*86400000).toISOString().slice(0,10);
 $('reportTo').value=today();$('reportFrom').value=today().slice(0,8)+'01';function sync(){$('exportExcel').disabled=!report}
 return {extendOrder,extendPurchase,openCost,sync,async openDashboard(){operations.showView('reports');await loadReport()},clear(){epoch++;report=null;settings=null;jobStatus=null;submitForm=null;for(const id of ['reportSummary','reportDetails','analyticsChart','analyticsSummary','analyticsDetails','expenseList','jobStatusList','financeActionForm'])$(id).replaceChildren();$('businessTasks').textContent='';$('reportWarnings').textContent='';$('discordWebhook').value='';sync()}};
}
