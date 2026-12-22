// 展示效果專用的九語文字。放在這裡而不是共用字典，結帳、會員、圖鑑和後台的打包檔就不會跟著變。
import {getLocale} from './storefront-locale.mjs';
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
const TEXT={
 menu:['選單','Menu','メニュー','메뉴','Menu','เมนู','Menu','Menú','Menu'],
 spotlight:['主打新品','New highlights','注目の新着','주목할 신상품','Hàng mới nổi bật','สินค้าใหม่แนะนำ','Produk baru unggulan','Novedades destacadas','Novidades em destaque'],
 prev:['上一件','Previous','前へ','이전','Trước','ก่อนหน้า','Sebelumnya','Anterior','Anterior'],
 next:['下一件','Next','次へ','다음','Tiếp theo','ถัดไป','Berikutnya','Siguiente','Próximo'],
 pause:['暫停輪播','Pause slideshow','自動再生を停止','자동 넘김 일시정지','Tạm dừng trình chiếu','หยุดสไลด์ชั่วคราว','Jeda slideshow','Pausar carrusel','Pausar carrossel'],
 play:['播放輪播','Play slideshow','自動再生を開始','자동 넘김 재생','Phát trình chiếu','เล่นสไลด์','Putar slideshow','Reproducir carrusel','Reproduzir carrossel'],
 finaleTop:['下一隻收藏','Your next catch','次の一匹は','다음 수집품은','Chú tiếp theo','ตัวต่อไปของคุณ','Koleksi berikutnya','Tu próxima pieza','Seu próximo item'],
 finaleBottom:['就在這裡','is right here','ここにいる','바로 여기에','đang ở ngay đây','อยู่ที่นี่แล้ว','ada di sini','está aquí','está aqui'],
 master:['大師球','Master Ball','マスターボール','마스터볼','Master Ball','มาสเตอร์บอล','Master Ball','Master Ball','Bola Mestra'],
 setOf:['{n} 隻一組','Set of {n}','{n}匹セット','{n}마리 세트','Bộ {n} con','ชุด {n} ตัว','Set isi {n}','Set de {n}','Kit com {n}'],
 set:['套組','Set','セット','세트','Trọn bộ','ชุดรวม','Set','Set','Kit'],
 skip:['略過','Skip','スキップ','건너뛰기','Bỏ qua','ข้าม','Lewati','Saltar','Pular']
};
export const showcaseKeys=()=>Object.keys(TEXT);
export const say=(key,lang=getLocale())=>TEXT[key][Math.max(0,LANGS.indexOf(lang))];
// data-say 換文字，data-say-label 換 aria-label
export function applyShowcaseText(doc=document){
 for(const e of doc.querySelectorAll('[data-say]'))e.textContent=say(e.dataset.say);
 for(const e of doc.querySelectorAll('[data-say-label]'))e.setAttribute('aria-label',say(e.dataset.sayLabel));
}
