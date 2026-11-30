import {getLocale,localeTag,tr} from './storefront-locale.mjs';

// Shop-only line shown when the live catalog is unavailable and the published snapshot is used.
// Japanese and Thai are not invented here; tr() falls back to the English sentence.
const zh='目前顯示備份的商品資料（{date}），價格與庫存請以 LINE 確認為準。';
const en='Showing a backup of the product catalog ({date}). Please confirm prices and stock on LINE.';
export function catalogBackupNotice(iso,lang=getLocale()){
 const date=new Date(iso).toLocaleString(localeTag(lang),{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
 return tr(zh,en,lang).replaceAll('{date}',date);
}
