// 後台訊息：開著視窗時顯示在最上層的視窗裡，沒開視窗就固定在畫面上方幾秒，捲到哪裡都看得到。
// 視窗後面的內容是點不到、也唸不到的，所以不能只寫在頁面上。
export const PIN_MS={ok:7000,error:20000};
// 視窗裡的訊息顯示不到這麼久就被關掉，算沒看到。
export const SEEN_MS=1000;
export function createMessages({doc,box,timers=globalThis,Observer=globalThis.MutationObserver,frame=f=>timers.setTimeout(f,30),now=()=>Date.now()}){
 const order=new WeakMap();let seq=0,last=null,turn=0,copy=null,reminder=null,pin=null;
 const opened=records=>{for(const r of records){const d=r.target;if(d.tagName==='DIALOG'&&d.open&&(r.oldValue==null||!order.has(d)))order.set(d,++seq)}};
 const observer=Observer?new Observer(records=>{opened(records);place()}):null;observer?.observe(doc.body,{subtree:true,attributes:true,attributeFilter:['open'],attributeOldValue:true});
 // 最後打開的視窗在最上層，和它在 HTML 裡的先後無關。
 function top(){if(observer)opened(observer.takeRecords());return [...doc.querySelectorAll('dialog[open]')].sort((a,b)=>(order.get(a)??0)-(order.get(b)??0)).at(-1)??null}
 // 只有同一個動作裡的訊息會帶進剛打開的視窗；之前的舊訊息不會。
 const fresh=()=>last?.turn===turn;
 function drop(){copy?.remove();copy=null}
 function place(){const d=top();
  if(reminder&&!reminder.closest('dialog[open]')){reminder.remove();reminder=null}
  // 表單送出成功後馬上關掉：訊息還沒來得及看，改放到畫面上方。已經看過的不再出現一次。
  const lost=!d&&last?.done&&fresh()&&last.shown&&!last.shown.open&&now()-last.at<SEEN_MS;
  if(!d){drop();if(last&&(!last.done||lost)){last.done=true;last.shown=null;unpin();box.classList.add('is-pinned');pin=timers.setTimeout(unpin,last.error?PIN_MS.error:PIN_MS.ok)}return}
  if(copy?.parentNode===d||!fresh())return;
  // 改在視窗裡顯示，畫面上方那一則就收掉，關掉視窗才不會又出現一次。
  drop();unpin();const m=copy=doc.createElement('p');m.className='dialog-message notice'+(last.error?' error':'');m.setAttribute('role',last.error?'alert':'status');d.prepend(m);
  // 先放進空的再寫字，報讀軟體才會唸。
  const text=last.text;last.done=true;last.shown=d;last.at=now();frame(()=>{m.textContent=text})}
 function unpin(){timers.clearTimeout(pin);pin=null;box.classList.remove('is-pinned')}
 return {top,
  // 一個動作（run）從開始到結束算同一輪：成功訊息出現後才重新打開的視窗，也要看得到。
  begin(){turn++;last=last&&{...last,turn:-1}},end(){place();last=last&&{...last,turn:-1};turn++},
  notify(text,error=false){box.textContent=text;box.classList.toggle('error',error);drop();last={text,error,turn,done:false};place()},
  // 提醒到點時正好開著視窗：放一份在視窗裡。
  remind(node){reminder?.remove();reminder=null;const d=node&&top();if(d){d.prepend(node);reminder=node}},
  clear(){drop();unpin();last=null;reminder?.remove();reminder=null}}
}
// 關閉有填寫內容的視窗前先問。回傳 changed() 供關閉按鈕使用。
// sending()：正在送出時一律不關也不問，失敗了內容才留得住。
export function guardForm(dialog,form,ask=globalThis.confirm,sending=()=>false){const read=()=>JSON.stringify([...form.querySelectorAll('input,select,textarea')].map(c=>c.type==='checkbox'||c.type==='radio'?c.checked:c.value));let start=read();
 const clean=()=>!sending()&&read()===start,ok=()=>!sending()&&(read()===start||ask('有改過的內容還沒儲存，確定要關閉嗎？'));
 let forced=null;
 dialog.oncancel=e=>{if(e.target!==dialog)return;
  // 連按幾次 Esc（或手機返回鍵）時，瀏覽器會直接關掉、不讓網頁擋：先記著，關了再問，不要關就原樣打開。
  if(e.cancelable===false){forced=clean()?null:{focus:dialog.ownerDocument?.activeElement};return}
  if(!ok())e.preventDefault()};
 dialog.onkeydown=e=>{if(e.key!=='Escape'||e.isComposing||e.defaultPrevented||clean())return;e.preventDefault();if(ok())dialog.close()};
 dialog.onclose=e=>{if(e.target!==dialog||!forced)return;const {focus}=forced;forced=null;if(ok())return;e.stopImmediatePropagation();dialog.showModal();focus?.focus?.()};
 return {reset(){start=read()},ok}}
