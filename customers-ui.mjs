import {initCrmUI} from './crm-ui.mjs';
import {renderCustomerPage} from './customer-page.mjs';
import {createCustomersService,buildRoster,filterRoster,rosterCsv,parseHistoryImport,profilePayload,usedPlatforms,IMPORT_HEADERS} from './customers-service.mjs';
const $=id=>document.getElementById(id);
const money=n=>'NT$ '+Number(n??0).toLocaleString('zh-TW');
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function btn(label,fn,cls='alt'){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b}
const hhmm=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false}).format(t);
function stamp(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `import-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`}

// 舊版名單展開狀態下，再次進「客人名單」超過這個時間才重讀（毫秒）。
export const LEGACY_FRESH_MS=60000;
export function initCustomersUI({client,run,notify,loadOrders,showView}){
 const service=createCustomersService(client);let roster=[],epoch=0,editing=null,parsed=null,rosterAt=0,legacyLoading=null;
 // 單一客人頁：客人名單與 CRM 卡片開同一頁，統計都來自 roster（同一份）
 function openPage(entry,crmRow,name){$('customerDetailTitle').textContent=name;renderCustomerPage($('customerDetailBody'),{entry,crm:crmRow,onEdit:entry?()=>{$('customerDetailDialog').close();edit(entry)}:null});$('customerDetailDialog').showModal()}
 const crm=initCrmUI({client,run,notify,getRoster:()=>roster,
  openCustomerPage:r=>openPage(roster.find(c=>c.profileId===r.customer_id)??null,r,r.display_name||'（未命名）'),
  onDealsChanged:async()=>{await load();await crm.load(true)}});
 async function load(){const e=epoch;const [orders,history,profiles,deals]=await Promise.all([loadOrders(),service.history(),service.profiles(),service.acceptedDeals()]);if(e!==epoch)return;roster=buildRoster({orders,history,profiles,deals});rosterAt=Date.now();syncPlatforms();render()}
 function syncPlatforms(){const platforms=usedPlatforms(roster),sel=$('customerPlatform'),cur=sel.value;sel.replaceChildren(new Option('全部平台',''),...platforms.map(p=>new Option('有 '+p,p)));sel.value=platforms.includes(cur)?cur:'';$('customerPlatformList').replaceChildren(...platforms.map(p=>new Option(p,p)))}
 function contactRow(platform='',handle=''){const row=el('div','','actions');row.style.flexWrap='nowrap';const p=el('input');p.setAttribute('list','customerPlatformList');p.placeholder='平台';p.maxLength=30;p.value=platform;p.dataset.role='platform';p.style.flex='0 0 38%';const h=el('input');h.placeholder='帳號、名稱或連結';h.maxLength=200;h.value=handle;h.dataset.role='handle';const x=btn('刪除',()=>row.remove());x.style.flex='0 0 auto';row.append(p,h,x);$('customerContactRows').append(row)}
 function filters(){return {search:$('customerSearch').value,minCount:Number($('customerMinCount').value),inactiveDays:Number($('customerInactive').value),marketableOnly:$('customerMarketable').checked,platform:$('customerPlatform').value}}
// 精簡版（Jacky 12/09「有點雜亂」）：一位客人一張小卡，整張點下去開客人頁；買過的品項、其他名稱、全部聯絡方式都放進客人頁。
 function render(){const list=filterRoster(roster,filters()),box=$('customerList');box.replaceChildren();box.className='record-list customer-rows';
  const repeat=roster.filter(c=>c.count>=2).length;
  $('customerSummary').textContent=`${roster.length} 位客人・回購 ${repeat} 位`+(rosterAt?`・更新 ${hhmm(rosterAt)}`:'')+(list.length!==roster.length?`・符合 ${list.length} 位`:'')+((roster.pending??[]).length?`。⚠️ ${roster.pending.length} 筆購買的名稱對到多位客人，未計入（${[...new Set(roster.pending.map(p=>p.name))].slice(0,5).join('、')}），請到客人資料把名稱改成可區分。`:'');
  if(!list.length){box.append(el('p','沒有符合條件的客人。','muted'));return}
  for(const c of list){const card=el('article','','record customer-row');card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','開啟客人頁：'+c.alias);
   card.onclick=e=>{if(!e.target.closest('button'))detail(c)};card.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target===card){e.preventDefault();detail(c)}};
   const head=el('div','','customer-row-head'),name=el('strong',c.alias,'customer-row-name');if(c.doNotMarket)name.append(el('span','勿廣告','tag error'));
   head.append(name,el('span',`${c.count} 次・${money(c.total)}`,'customer-row-total'));
   const first=c.contacts[0],when=c.lastDate?`${c.lastDate.slice(5).replace('-','/')}${c.daysSince!=null?`（${c.daysSince} 天前）`:''}`:'—';
   const meta=el('p',`最後 ${when}・${first?`${first.platform} ${first.handle}${c.contacts.length>1?` +${c.contacts.length-1}`:''}`:'未填聯絡'}`,'customer-row-meta');
   const last=c.purchases?.[0]?.item;const edit_=btn(c.profileId?'編輯':'建資料',()=>edit(c),'alt customer-row-edit');
   card.append(head,meta);if(last)card.append(el('p','最近買：'+last+(c.items.length>1?`（共 ${c.items.length} 項）`:''),'customer-row-last'));card.append(edit_);box.append(card)}}
 function detail(c){openPage(c,crm.rowFor(c.profileId),c.alias)}
 function edit(c){editing=c?.profileId??null;const f=$('customerForm');f.reset();$('customerFormTitle').textContent=c?(c.profileId?'編輯客人資料':'建立客人資料'):'新增客人';
  if(c){f.alias.value=c.alias;f.other_aliases.value=[...c.otherAliases,...(c.profileId?[]:c.namesSeen)].join('、');f.do_not_market.checked=c.doNotMarket;f.note_private.value=c.note}
  $('customerContactRows').replaceChildren();for(const x of (c?.contacts??[]).filter(x=>x.platform!=='訂單填寫'||!c.profileId))contactRow(x.platform,x.handle);if(!$('customerContactRows').children.length)contactRow();
  $('customerDialog').showModal()}
 $('customerForm').onsubmit=event=>{event.preventDefault();run(async()=>{const f=event.target;const payload=profilePayload({alias:f.alias.value,other_aliases:f.other_aliases.value,contacts:[...$('customerContactRows').children].map(r=>({platform:r.querySelector('[data-role=platform]').value,handle:r.querySelector('[data-role=handle]').value})),do_not_market:f.do_not_market.checked,note_private:f.note_private.value});
  await service.saveProfile(editing,payload);$('customerDialog').close();notify('客人資料已儲存。');await load()})};
 function previewImport(){const text=$('customerImportText').value;parsed=parseHistoryImport(text);const box=$('customerImportPreview');box.replaceChildren();
  const ok=parsed.rows.length&&!parsed.errors.length;box.append(el('p',`可匯入 ${parsed.rows.length} 筆，錯誤 ${parsed.errors.length} 筆，重複略過 ${parsed.duplicates.length} 筆。`,ok?'':'error'));
  for(const m of [...parsed.errors,...parsed.duplicates].slice(0,30))box.append(el('p',m,'muted'));
  if(parsed.rows.length){const sample=el('ul');for(const r of parsed.rows.slice(0,8))sample.append(el('li',`${r.customer_alias}｜${r.purchased_on} ${r.purchased_time||'未記時'}｜${r.item_text}｜${money(r.amount_twd)}`));box.append(sample)}
  $('confirmCustomerImport').disabled=!ok}
 $('customerImportText').oninput=()=>{parsed=null;$('confirmCustomerImport').disabled=true};
 $('customerImportFile').onchange=event=>run(async()=>{const file=event.target.files?.[0];if(!file)return;if(file.size>2_000_000)throw Error('檔案超過 2MB。');$('customerImportText').value=await file.text();previewImport()});
 $('previewCustomerImport').onclick=()=>run(async()=>previewImport());
 $('confirmCustomerImport').onclick=()=>run(async()=>{if(!parsed||parsed.errors.length||!parsed.rows.length)throw Error('請先預覽並修正錯誤。');const batch=$('customerImportBatch').value.trim()||stamp();
  const r=await service.importHistory(parsed.rows,batch);$('customerImportDialog').close();notify(`已匯入 ${r.inserted} 筆（批次 ${batch}）${r.skipped?`，${r.skipped} 筆先前已匯入過，略過`:''}。`);parsed=null;await load()});
 $('deleteCustomerBatch').onclick=()=>run(async()=>{const batch=$('customerImportBatch').value.trim();if(!batch)throw Error('請在「批次名稱」填要刪除的批次。');if(!confirm(`確定刪除批次「${batch}」的所有歷史購買？後台訂單不受影響。`))return;
  const n=await service.deleteBatch(batch);notify(`已刪除批次 ${batch} 共 ${n} 筆。`);$('customerImportDialog').close();await load()});
 $('openCustomerImport').onclick=()=>{$('customerImportText').value='';$('customerImportBatch').value=stamp();$('customerImportPreview').replaceChildren(el('p','第一列欄位：'+IMPORT_HEADERS.join(',')+'。日期可寫 2026-09-07 或 9/7（預設今年），時間不知道就留空。','muted'));$('confirmCustomerImport').disabled=true;$('customerImportDialog').showModal()};
 $('exportCustomers').onclick=()=>run(async()=>{const list=filterRoster(roster,filters());const blob=new Blob([rosterCsv(list)],{type:'text/csv;charset=utf-8'});const a=el('a');a.href=URL.createObjectURL(blob);a.download=`客人名單-${new Date().toISOString().slice(0,10)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);notify(`已匯出 ${list.length} 位客人。`)});
 $('backupCustomers').onclick=()=>run(async()=>{const doc=await service.backup();const blob=new Blob([JSON.stringify(doc)],{type:'application/json'});const a=el('a');a.href=URL.createObjectURL(blob);a.download=`客人資料備份-${doc.created_at.slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);notify(`已備份 ${doc.profiles.length} 位客人資料、${doc.history.length} 筆歷史購買。請存到私人雲端，不要上傳到公開地方。`)});
 $('restoreCustomersFile').onchange=event=>run(async()=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;if(file.size>20_000_000)throw Error('檔案超過 20MB。');let doc;try{doc=JSON.parse(await file.text())}catch{throw Error('檔案不是有效的 JSON。')}
  const r=await service.restore(doc);notify(`還原完成：補回 ${r.profiles} 位客人資料、${r.history} 筆歷史購買、${r.crm??0} 筆 CRM 紀錄；${r.skipped} 筆已存在，保留現有內容。`);await load()});
 $('addCustomerContact').onclick=()=>contactRow();
 $('addCustomer').onclick=()=>edit(null);
 $('reloadCustomers').onclick=()=>run(load);
 for(const id of ['customerSearch','customerMinCount','customerInactive','customerMarketable','customerPlatform'])$(id).addEventListener('input',render);
 syncPlatforms();
 // 會員中心 P0（12/17）：進「客人名單」先切畫面，會員名單由 checkout-admin-ui 自動讀取。
 // 舊版名單（全部訂單＋歷史購買＋客人資料）與 Threads CRM（十幾張表）都收在「更多」裡，原本每次進頁都先整包下載完才切畫面；
 // 改成「更多」展開時才讀，已展開的話再次進頁超過 60 秒才重讀，減少 Supabase 流量。
 const ws=$('customersWorkspace'),legacy=ws?.querySelector('details.fold-legacy'),crmFold=ws?.querySelector('details.fold-crm');
 function refreshLegacy({force=false,withCrm=false}={}){
  if(legacyLoading)return legacyLoading;
  const stale=force||!rosterAt||Date.now()-rosterAt>LEGACY_FRESH_MS;if(!stale&&!withCrm)return Promise.resolve();
  const e=epoch;if(stale)$('customerSummary').textContent='讀取舊版名單中…';
  legacyLoading=(async()=>{if(stale)await load();if(e===epoch&&crmFold?.open)await crm.load(stale||force)})()
   .catch(error=>{if(e!==epoch)return;$('customerSummary').textContent='舊版名單讀取失敗，請按「重新載入」重試。';notify('舊版名單讀取失敗：'+(error?.message||error),true)})
   .finally(()=>{legacyLoading=null});
  return legacyLoading}
 legacy?.addEventListener('toggle',()=>{if(legacy.open)refreshLegacy()});
 crmFold?.addEventListener('toggle',()=>{if(crmFold.open)refreshLegacy({withCrm:true})});
 $('tabCustomers').onclick=()=>{showView('customers');if(legacy?.open)refreshLegacy({withCrm:true})};
 return {clear(){epoch++;roster=[];rosterAt=0;editing=null;parsed=null;for(const id of ['customerList','customerDetailBody','customerImportPreview','customerContactRows'])$(id).replaceChildren();$('customerImportText').value='';$('customerForm').reset()}};
}
