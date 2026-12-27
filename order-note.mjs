// 後台顯示客人備註：訂單詳情、清單、確認視窗共用。備註是客人打的字，一律用 textContent 顯示，不當成 HTML。
export const NOTE_TITLE='📝 客人備註';
export const noteText=v=>String(v??'').replace(/\r\n?/g,'\n').trim();
// 清單用的一行摘要：換行和連續空白併成一格，超過 max 個字才加「…」。表情符號不會被切成半個。
const chars=t=>typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('zh-Hant').segment(t)].map(s=>s.segment):[...t];
export function notePreview(v,max=30){const list=chars(noteText(v).replace(/\s+/g,' '));return list.length>max?list.slice(0,max).join('').trimEnd()+'…':list.join('')}
// 瀏覽器內建的確認視窗會自己截掉太長的字，所以先截好並寫明。
export function noteForConfirm(v,max=300){const t=noteText(v);if(!t)return '';const list=chars(t);return `\n\n${NOTE_TITLE}：\n`+(list.length>max?list.slice(0,max).join('')+'…\n（備註較長，全文在訂單上方）':t)}
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
// 完整備註；沒有就回 null，不佔位置。
export function noteBox(v,title=NOTE_TITLE){const t=noteText(v);if(!t)return null;const box=el('div',null,'customer-note');box.append(el('strong',title,'note-title'),el('p',t,'note-text'));return box}
// 清單一列的備註；沒有就回 null。
export function noteLine(v){const t=notePreview(v);return t?el('p','📝 備註：'+t,'row-note'):null}
// 自助訂單清單的 RPC 沒有備註，用後台本來就能讀的 orders 補上。自助單送出後備註不能改（資料庫鎖定），所以每張只讀一次。
export function createNotes(client,size=50){let cache=new Map(),turn=0;
 return {clear(){turn++;cache=new Map()},
  async load(ids){const mine=turn,need=[...new Set(ids)].filter(id=>id&&!cache.has(id));
   for(let i=0;i<need.length;i+=size){const part=need.slice(i,i+size),{data,error}=await client.from('orders').select('id,customer_note').in('id',part);if(mine!==turn)return null;if(error)throw error;for(const id of part)cache.set(id,noteText((data||[]).find(r=>r.id===id)?.customer_note))}
   return mine===turn?cache:null}}}
// rows：[[訂單 id, 那一列]]。先畫清單，備註讀到再補；讀不到要說，不能讓人以為沒有備註。
export async function fillNotes(notes,rows,warn){if(!rows.length)return;let map;try{map=await notes.load(rows.map(r=>r[0]))}catch{warn?.(el('p','備註讀取失敗，請開訂單查看有沒有備註。','note-failed'));return}
 if(map)for(const [id,row] of rows){const line=noteLine(map.get(id));if(line)row.append(line)}}
