// 記住這個動作送出過什麼：逾時或斷線時，才說得準是「不確定有沒有成功」還是「只是沒讀到」。
const READ_ACTION=/^(list|detail|settings|report|category_report|fee_quote|status|history|orders|admins|summary|activity|numbers|find_order|overview|export|preview)$/;
const READ_RPC=/\/rpc\/(store_admin_status|admin_analytics_report|admin_background_catalog|admin_backup_document|admin_crm_import_(suggestions|threads))\b/;
export function requestKind(url,init={}){const method=String(init.method||'GET').toUpperCase();
 if(method==='GET'||method==='HEAD'||/\/auth\/v1\//.test(url)||READ_RPC.test(url))return 'read';
 try{if(/\/rpc\//.test(url)&&READ_ACTION.test(JSON.parse(init.body)?.p_action))return 'read'}catch{}
 return 'write'}
export function createRequestState(fetcher=(...a)=>fetch(...a)){let failed=null,wrote=false;
 return {begin(){failed=null;wrote=false},get failed(){return failed},get wrote(){return wrote},
  async fetch(input,init={}){const kind=requestKind(String(input?.url??input),{method:init?.method??input?.method,body:init?.body});const bad=()=>{if(failed!=='write')failed=kind};
   try{const r=await fetcher(input,init);if(r.status>=500||r.status===408)bad();else if(r.ok&&kind==='write')wrote=true;return r}catch(e){bad();throw e}}}}
// 沒收到回應時怎麼說。說不準就當成可能已經成功，不叫人直接重按。
export function noAnswerText(state){
 if(state?.failed!=='read')return '連線逾時或中斷，不確定剛才有沒有成功。請先重新開啟訂單確認，再決定要不要重按。';
 return state.wrote?'剛才的動作已完成，但畫面沒有更新。請重新載入確認，不要重按。':'連線逾時或中斷，資料沒有讀到。請檢查網路後再試一次。'}
// 沒有專用說明的錯誤：不顯示英文原文，留錯誤碼方便回報。
export function plainError(error){const message=error?.message||'';if(/[\u3400-\u9fff]/.test(message))return message;
 const code=String(error?.code||error?.status||error?.name||'').replace(/[^\w-]/g,'').slice(0,40);
 return `操作沒有完成${code&&code!=='Error'?`（錯誤碼 ${code}）`:''}。請重新載入再試一次；還是不行，請把這段訊息截圖留存。`}
