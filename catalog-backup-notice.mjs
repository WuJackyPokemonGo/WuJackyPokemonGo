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
// 還在讀最新資料（只是慢）：先看備份，讀到會自動換上。確定讀不到才用上面那組。
const BACKUP_WAITING={
 zh:'連線較慢，先顯示備份（{date}）；最新資料到了會自動更新並恢復下單。',
 en:'The connection is slow, so a backup copy is shown first ({date}). The page will update by itself and ordering will resume once the latest data arrives.',
 ja:'接続に時間がかかっているため、先にバックアップを表示しています（{date}）。最新データを取得できしだい自動で更新し、注文できるようになります。',
 ko:'연결이 느려 백업 내용을 먼저 표시합니다({date}). 최신 정보를 받으면 자동으로 바뀌고 다시 주문할 수 있습니다.',
 vi:'Kết nối đang chậm nên tạm hiển thị bản sao lưu ({date}). Khi có dữ liệu mới nhất, trang sẽ tự cập nhật và bạn có thể đặt hàng lại.',
 th:'การเชื่อมต่อช้า จึงแสดงข้อมูลสำรองก่อน ({date}) เมื่อได้ข้อมูลล่าสุด หน้านี้จะอัปเดตเองและสั่งซื้อได้ตามปกติ',
 id:'Koneksi sedang lambat, jadi salinan cadangan ditampilkan dulu ({date}). Halaman akan diperbarui otomatis dan pemesanan dibuka lagi setelah data terbaru masuk.',
 es:'La conexión es lenta; primero se muestra una copia de respaldo ({date}). La página se actualizará sola y podrás volver a pedir cuando lleguen los datos más recientes.',
 pt:'A conexão está lenta; primeiro mostramos uma cópia de segurança ({date}). A página será atualizada sozinha e os pedidos voltarão quando os dados mais recentes chegarem.'
};
// 備份裡沒有的商品：可能是剛上架，不能說已下架。waiting＝還在讀，failed＝這次沒讀到。
const PRODUCT_CHECK={
 waiting:{zh:'正在確認這項商品的最新資料。',en:'Checking the latest details for this product.',ja:'この商品の最新情報を確認しています。',ko:'이 상품의 최신 정보를 확인하고 있습니다.',vi:'Đang kiểm tra thông tin mới nhất của sản phẩm này.',th:'กำลังตรวจสอบข้อมูลล่าสุดของสินค้านี้',id:'Sedang memeriksa info terbaru produk ini.',es:'Estamos comprobando los datos más recientes de este producto.',pt:'Estamos verificando os dados mais recentes deste produto.'},
 failed:{zh:'目前無法確認這項商品的最新資料，請稍後再試，或透過 LINE 聯絡。',en:"We can't check the latest details for this product right now. Please try again later or contact us on LINE.",ja:'現在、この商品の最新情報を確認できません。しばらくしてからお試しいただくか、LINEでお問い合わせください。',ko:'지금 이 상품의 최신 정보를 확인할 수 없습니다. 잠시 후 다시 시도하거나 LINE으로 문의해 주세요.',vi:'Hiện chưa kiểm tra được thông tin mới nhất của sản phẩm này. Vui lòng thử lại sau hoặc liên hệ qua LINE.',th:'ขณะนี้ยังตรวจสอบข้อมูลล่าสุดของสินค้านี้ไม่ได้ กรุณาลองใหม่ภายหลังหรือติดต่อทาง LINE',id:'Info terbaru produk ini belum bisa diperiksa. Silakan coba lagi nanti atau hubungi kami via LINE.',es:'Ahora no podemos comprobar los datos más recientes de este producto. Inténtalo más tarde o contáctanos por LINE.',pt:'No momento não conseguimos verificar os dados mais recentes deste produto. Tente mais tarde ou fale conosco pelo LINE.'}
};
const ORDER_STATE={
 checking:{
  zh:'正在重新確認目前能不能自助下單，請稍候。',
  en:'Checking again whether online checkout is available. Please wait a moment.',
  ja:'オンライン注文を利用できるか、もう一度確認しています。少々お待ちください。',
  ko:'온라인 결제를 이용할 수 있는지 다시 확인하고 있습니다. 잠시만 기다려 주세요.',
  vi:'Đang kiểm tra lại xem có thể thanh toán trên trang hay không. Vui lòng chờ một chút.',
  th:'กำลังตรวจสอบอีกครั้งว่าสั่งซื้อออนไลน์ได้หรือไม่ กรุณารอสักครู่',
  id:'Sedang memeriksa lagi apakah checkout online tersedia. Mohon tunggu sebentar.',
  es:'Estamos comprobando de nuevo si el pago en línea está disponible. Espera un momento.',
  pt:'Estamos verificando novamente se o checkout online está disponível. Aguarde um momento.'
 },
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
export function catalogBackupNotice(iso,lang=getLocale(),waiting=false){
 const date=new Date(iso).toLocaleString(localeTag(lang),{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return pick(waiting?BACKUP_WAITING:BACKUP,lang).replaceAll('{date}',date);
}
export function productCheckNotice(waiting,lang=getLocale()){return pick(PRODUCT_CHECK[waiting?'waiting':'failed'],lang)}
// state: 'paused'（店主關閉）、'error'（結帳設定讀不到）或 'checking'（重讀失敗，正在再試）；其他狀態回傳空字串。
export function orderStateNotice(state,lang=getLocale()){return ORDER_STATE[state]?pick(ORDER_STATE[state],lang):''}
export const NOTICE_LANGS=Object.keys(BACKUP);
