import {getLocale,localeTag} from './storefront-locale.mjs';

// 商品目錄的下單狀態文案（Jacky／GPT 12/14 第三輪）。四種狀態要分清楚，不能混用：
// 1. 正常：支援自助結帳（shop.html 的 selfOrderNotice，不在這裡）。
// 2. 店主暫停：即時資料正常，但結帳設定 enabled=false →「暫停自助下單」。
// 3. 即時資料載入失敗、改用備份 →「無法取得最新商品資料」，不說「暫停」，以免買家以為店主停止營業。
// 4. 即時與備份都失敗 → storefront.mjs 的「商品資料暫時無法載入」＋重新載入按鈕。
// 另有：商品正常但結帳設定讀不到 →「結帳功能暫時無法確認」，同樣不說「暫停」。
// 九種語言都在這裡，不靠英文代替。
const BACKUP={
 zh:'目前無法取得最新商品資料，暫時顯示備份內容（{date}）。如需購買，請透過 LINE 聯絡。',
 en:"We can't load the latest product data right now, so a backup copy is shown ({date}). To buy, please contact us on LINE.",
 ja:'現在、最新の商品データを取得できないため、バックアップを表示しています（{date}）。ご購入はLINEでお問い合わせください。',
 ko:'현재 최신 상품 정보를 불러올 수 없어 백업 내용을 표시하고 있습니다({date}). 구매하시려면 LINE으로 문의해 주세요.',
 vi:'Hiện không thể tải dữ liệu sản phẩm mới nhất nên đang hiển thị bản sao lưu ({date}). Nếu muốn mua, vui lòng liên hệ qua LINE.',
 th:'ขณะนี้ไม่สามารถโหลดข้อมูลสินค้าล่าสุดได้ จึงแสดงข้อมูลสำรอง ({date}) หากต้องการซื้อ กรุณาติดต่อทาง LINE',
 id:'Data produk terbaru belum bisa dimuat, jadi sementara ditampilkan salinan cadangan ({date}). Untuk membeli, silakan hubungi kami via LINE.',
 es:'No podemos cargar los datos más recientes de los productos; se muestra una copia de respaldo ({date}). Para comprar, contáctanos por LINE.',
 pt:'Não foi possível carregar os dados mais recentes dos produtos; exibimos uma cópia de segurança ({date}). Para comprar, fale conosco pelo LINE.'
};
const ORDER_STATE={
 paused:{
  zh:'目前暫停自助下單，請先透過官方 LINE 洽購。',
  en:'Self-service checkout is paused. Please contact us on official LINE.',
  ja:'現在、セルフ注文を一時停止しています。公式LINEからお問い合わせください。',
  ko:'현재 셀프 주문이 일시 중지되었습니다. 공식 LINE으로 문의해 주세요.',
  vi:'Hiện tạm dừng tự đặt hàng. Vui lòng liên hệ qua LINE chính thức.',
  th:'ขณะนี้ปิดการสั่งซื้อด้วยตนเองชั่วคราว กรุณาติดต่อทาง LINE อย่างเป็นทางการ',
  id:'Checkout mandiri sedang dijeda. Silakan hubungi kami via LINE resmi.',
  es:'El pago por tu cuenta está pausado. Contáctanos por el LINE oficial.',
  pt:'O checkout por conta própria está pausado. Fale conosco pelo LINE oficial.'
 },
 error:{
  zh:'結帳功能暫時無法確認，請重新整理頁面再試；也可以透過官方 LINE 洽購。',
  en:"We can't tell right now whether online checkout is available. Please refresh the page and try again, or contact us on official LINE.",
  ja:'現在、オンライン注文を利用できるか確認できません。ページを再読み込みしてお試しいただくか、公式LINEからお問い合わせください。',
  ko:'지금 온라인 결제를 이용할 수 있는지 확인할 수 없습니다. 페이지를 새로고침해 다시 시도하거나 공식 LINE으로 문의해 주세요.',
  vi:'Hiện chưa kiểm tra được có thể thanh toán trên trang hay không. Vui lòng tải lại trang và thử lại, hoặc liên hệ qua LINE chính thức.',
  th:'ขณะนี้ยังตรวจสอบไม่ได้ว่าสั่งซื้อออนไลน์ได้หรือไม่ กรุณารีเฟรชหน้าแล้วลองอีกครั้ง หรือติดต่อทาง LINE อย่างเป็นทางการ',
  id:'Saat ini belum bisa dipastikan apakah checkout online tersedia. Muat ulang halaman dan coba lagi, atau hubungi kami via LINE resmi.',
  es:'Ahora mismo no podemos comprobar si el pago en línea está disponible. Recarga la página e inténtalo de nuevo, o contáctanos por el LINE oficial.',
  pt:'No momento não conseguimos verificar se o checkout online está disponível. Recarregue a página e tente novamente, ou fale conosco pelo LINE oficial.'
 }
};
const pick=(table,lang)=>table[lang]??table.en;
export function catalogBackupNotice(iso,lang=getLocale()){
 const date=new Date(iso).toLocaleString(localeTag(lang),{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return pick(BACKUP,lang).replaceAll('{date}',date);
}
// state: 'paused'（店主關閉）或 'error'（結帳設定讀不到）；其他狀態回傳空字串。
export function orderStateNotice(state,lang=getLocale()){return ORDER_STATE[state]?pick(ORDER_STATE[state],lang):''}
export const NOTICE_LANGS=Object.keys(BACKUP);
