// 語言檔讀不到：畫面先用中文，用客人選的語言說明，並可以再試一次。
import {failedToLoad,getLocale} from './storefront-locale.mjs';
export const LOCALE_PROBLEM={ja:['日本語を読み込めませんでした。中国語で表示しています。','再試行'],ko:['한국어를 불러오지 못해 중국어로 표시하고 있습니다.','다시 시도'],vi:['Không tải được tiếng Việt nên trang đang hiển thị tiếng Trung.','Thử lại'],th:['โหลดภาษาไทยไม่สำเร็จ จึงแสดงเป็นภาษาจีนอยู่','ลองอีกครั้ง'],id:['Bahasa Indonesia gagal dimuat, jadi halaman tampil dalam bahasa Mandarin.','Coba lagi'],es:['No se pudo cargar el español; la página se muestra en chino.','Reintentar'],pt:['Não foi possível carregar o português; a página está em chinês.','Tentar de novo']};
export function showLocaleProblem(select,doc=document){
 const wanted=failedToLoad(),old=doc.getElementById('localeProblem');select.value=getLocale();if(!wanted){old?.remove();return}
 const [text,again]=LOCALE_PROBLEM[wanted],box=old??doc.createElement('p'),words=doc.createElement('span'),retry=doc.createElement('button');box.id='localeProblem';box.className='locale-problem wrap';box.lang=wanted;box.setAttribute('role','status');
 words.textContent=text+' ';retry.type='button';retry.textContent=again;retry.onclick=()=>{retry.disabled=true;select.value=wanted;select.dispatchEvent(new Event('change'))};box.replaceChildren(words,retry);
 if(!old)doc.querySelector('header')?.after(box)}
