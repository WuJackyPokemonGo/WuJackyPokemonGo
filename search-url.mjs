// 商品搜尋與網址 ?q= 同步（Dot 品管 12/15）：
// 搜尋框改字時更新 q、清除時移除 q，lang、product 等其他參數原樣保留；
// 用 replaceState，不在瀏覽紀錄每打一個字就多一筆。
export const SEARCH_PARAM_MAX=100;

export const normalizeSearchParam=value=>String(value??'').trim().slice(0,SEARCH_PARAM_MAX);

export function searchUrl(href,value){
 const url=new URL(href);
 const q=normalizeSearchParam(value);
 if(q)url.searchParams.set('q',q);else url.searchParams.delete('q');
 return url;
}

export function createSearchParamSync({getHref=()=>location.href,replace=url=>history.replaceState(history.state,'',url),delay=300,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let timer=null,pending=null;
 const write=value=>{const url=searchUrl(getHref(),value);if(url.href!==getHref())try{replace(url)}catch{}};
 const flush=()=>{if(timer!=null){clearTimer(timer);timer=null}if(pending!=null){const v=pending;pending=null;write(v)}};
 return {
  // 清空時立即寫入：重新整理在 pagehide 之前就已決定網址，延遲寫入會把舊 q 帶回來。
  schedule(value){pending=value;if(timer!=null)clearTimer(timer);if(!normalizeSearchParam(value)){flush();return}timer=setTimer(flush,delay)},
  now(value){pending=value;flush()},
  flush,
 };
}
