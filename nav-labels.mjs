// 共用選單的九語名稱；與商品頁字典相同（tests/site-clarity-20261225.test.mjs 會比對）。購買須知頁只載這一份，不用載整本字典。
export const NAV_LANGS=["zh","en","ja","ko","vi","th","id","es","pt"];
export const NAV_LABELS={
 "首頁":["首頁","Home","ホーム","홈","Trang chủ","หน้าแรก","Beranda","Inicio","Início"],
 "商品目錄":["商品目錄","Collection","商品一覧","상품 목록","Danh mục sản phẩm","รายการสินค้า","Katalog produk","Catálogo","Catálogo de produtos"],
 "背景圖鑑":["背景圖鑑","Backgrounds","背景図鑑","배경 도감","Bộ sưu tập phông nền","สารานุกรมพื้นหลัง","Koleksi latar","Colección de fondos","Coleção de fundos"],
 "世界地圖":["世界地圖","World map","世界地図","세계 지도","Bản đồ thế giới","แผนที่โลก","Peta dunia","Mapa mundial","Mapa-múndi"],
 "購買須知":["購買須知","Before you buy","ご購入前の注意","구매 안내","Lưu ý khi mua","ข้อควรรู้ก่อนซื้อ","Info pembelian","Antes de comprar","Antes de comprar"],
 "購物車":["購物車","Cart","カート","장바구니","Giỏ hàng","ตะกร้าสินค้า","Keranjang","Carrito","Carrinho"],
 "會員登入":["會員登入","Sign in","ログイン","로그인","Đăng nhập","เข้าสู่ระบบ","Masuk","Iniciar sesión","Entrar"],
 "官方 LINE ↗":["官方 LINE ↗","Official LINE ↗","公式LINE ↗","공식 LINE ↗","LINE chính thức ↗","LINE ทางการ ↗","LINE resmi ↗","LINE oficial ↗","LINE oficial ↗"]
};
export const navLabel=(key,lang)=>NAV_LABELS[key]?.[Math.max(0,NAV_LANGS.indexOf(lang))]??key;
