// 後台顯示訂單備註：清單、訂單詳情、確認視窗共用。備註是客人打的字，一律用 textContent 顯示，不當成 HTML。
// 三種狀態分開：undefined＝沒讀到，寫「讀取失敗」；空的＝真的沒寫，寫「無」；還在讀寫「讀取中…」。沒讀到絕對不能寫「無」。
export const NOTE_TITLE='📝 客人備註',SHOP_NOTE_TITLE='📝 訂單備註';
// 自助單的備註是客人寫的，手動訂單的是店家自己寫的，名稱不能混。
export const noteTitle=self=>self?NOTE_TITLE:SHOP_NOTE_TITLE;
// 自助單下單時由資料庫寫入固定格式的聯絡欄，送出後不能改。
export const isSelfOrder=o=>o?.channel==='website'&&/^LINE ID: [^]*｜LINE 名稱: /.test(o.customer_contact_private??'');
// 客人頁和 CRM 用：這張單的備註（沒讀到保持 undefined）和是不是自助單。
export const orderNote=o=>({self:isSelfOrder(o),text:o.customer_note===null?'':o.customer_note});
export const noteText=v=>String(v??'').replace(/\r\n?/g,'\n').trim();
const FAILED='讀取失敗，請開訂單確認',NONE='無';
// 表情符號不會被切成半個。
const chars=t=>typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('zh-Hant').segment(t)].map(s=>s.segment):[...t];
// 瀏覽器內建的確認視窗會自己截掉太長的字，所以先截好並寫明。
export function noteForConfirm(v,title=NOTE_TITLE,{max=300,lines=12}={}){if(v===undefined)return `\n\n${title}：讀取失敗，請先取消，重新開啟訂單確認`;const t=noteText(v);if(!t)return `\n\n${title}：${NONE}`;
 const list=chars(t.split('\n').slice(0,lines).join('\n')),cut=list.slice(0,max).join('');return `\n\n${title}：\n`+(cut.length<t.length?cut+'…\n（備註較長，全文在訂單上方）':t)}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const stateOf=v=>v===undefined?' is-failed':noteText(v)?'':' is-empty';
const say=v=>v===undefined?FAILED:noteText(v)||NONE;
// 詳情和確認收款用的區塊：有備註時標題獨立一行、字放大。
export function noteBox(v,title=NOTE_TITLE){const t=noteText(v),box=el('div',null,'customer-note'+stateOf(v));if(t)box.append(el('strong',title,'note-title'),el('p',t,'note-text'));else box.append(el('p',`${title}：${say(v)}`,'note-none'));return box}
// 清單一列的備註：全文、保留換行。
const fill=(line,v,title)=>{line.textContent=`${title}：${say(v)}`;line.className='row-note'+stateOf(v);return line};
export const noteLine=(v,title=NOTE_TITLE)=>fill(el('p'),v,title);
// 自助訂單清單的 RPC 沒有備註，用後台本來就能讀的 orders 補上。自助單送出後備註不能改（資料庫鎖定），所以每張只讀一次。
// 回傳的 Map 只有真的讀到的訂單；讀取失敗、沒回傳的不放進去，下次會再讀。登出後才回來的回傳 null。
export function createNotes(client,size=50){let cache=new Map(),turn=0;
 return {clear(){turn++;cache=new Map()},
  async load(ids){const mine=turn,need=[...new Set(ids)].filter(id=>id&&!cache.has(id));
   for(let i=0;i<need.length;i+=size){let data=null;try{const r=await client.from('orders').select('id,customer_note').in('id',need.slice(i,i+size));if(!r.error)data=r.data}catch{}
    if(mine!==turn)return null;for(const r of data||[])if(r.customer_note!==undefined)cache.set(r.id,noteText(r.customer_note))}
   return cache}}}
// rows：[[訂單 id, 那一列]]，都是自助單。先畫清單並寫讀取中，讀到再換；讀不到每一張都要說，不能讓人以為沒有備註。
export async function fillNotes(notes,rows,warn){if(!rows.length)return;const lines=rows.map(([id,row])=>{const line=el('p',`${NOTE_TITLE}：讀取中…`,'row-note is-loading');row.append(line);return [id,line]});
 const map=await notes.load(rows.map(r=>r[0]));if(!map)return;let bad=0;for(const [id,line] of lines){if(!map.has(id))bad++;fill(line,map.get(id),NOTE_TITLE)}
 if(bad)warn?.(el('p',`有 ${bad} 張訂單的備註讀取失敗，請開訂單查看有沒有備註。`,'note-failed'))}
