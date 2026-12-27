// REVIEW ONLY：草稿，尚未部署。搭配 order-wait-reminders.sql。
// 套用時把這兩行加進 supabase/functions/store-maintenance/worker.mjs 和 supabase/production/store-maintenance/worker.mjs 的 discordText（放在「系統提醒」那行前面）。
const clean=v=>String(v??'').replace(/[\r\n]/g,' ').slice(0,120);
export function waitReminderText(payload){
 if(payload.type==='checkout_report_waiting')return `Wu Jacky 付款待核對提醒 ${clean(payload.code)}\n客人回報付款已 ${Number(payload.hours??0)} 小時，請到後台對帳。`;
 if(payload.type==='checkout_delivery_waiting')return `Wu Jacky 待交付提醒 ${clean(payload.code)}\n收款後已 ${Number(payload.hours??0)} 小時，請到後台確認交付。`;
 return null;
}
