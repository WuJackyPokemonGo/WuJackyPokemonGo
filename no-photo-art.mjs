// 沒有照片的商品：自家的色卡，不用官方素材。顏色依全國圖鑑編號的第一屬性（只列目前沒有照片的寶可夢），
// 套組、特殊地區型態或表上沒有的一律用中性色；畫面上不寫屬性名稱。
const DEX={grass:[1,546],fire:[4,58,146,850],water:[7,79,131,183,278,349,484],bug:[10,213,415],electric:[25,145,849],fighting:[68,106,107,237,870],rock:[140,524],normal:[143,519,585,819],ice:[144,363],dragon:[149,643,644,646],dark:[215],psychic:[280,527],steel:[808],flying:[821]};
const TYPE_OF=new Map(Object.entries(DEX).flatMap(([type,list])=>list.map(n=>[n,type])));
const REGIONAL=/阿羅拉|伽勒爾|洗翠|帕底亞|Alolan|Galarian|Hisuian|Paldean/i;
export function noPhotoTone(p){const list=p?.dex_numbers??[];return list.length===1&&!REGIONAL.test(`${p.name??''} ${p.name_en??''}`)&&TYPE_OF.get(list[0])||'neutral'}
// 品名拆成兩行：寶可夢、活動或背景。
export function noPhotoTitle(name){const m=String(name??'').match(/^(.+?)(?:\s+-\s+|-(?=[^\x00-\x7F])|-(?=\d{4}))(.+)$/);return m?[m[1],m[2]]:[String(name??''),'']}
export function noPhotoArt(p,{name,t,doc=document}){
 const el=(tag,text,cls)=>{const e=doc.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
 const box=el('div','','cover noimage tone-'+noPhotoTone(p)),[full,sub]=noPhotoTitle(name),title=full.replace(/（(?:超)?極巨化）|^(?:Dynamax|Gigantamax)\s+/g,'').trim()||full,marks=el('span','','np-marks');
 box.append(el('b',title,'np-title'));if(sub)box.append(el('span',sub,'np-sub'));
 for(const tag of ['色違','背景'])if((p.tags??[]).includes(tag))marks.append(el('i',(tag==='色違'?'✦ ':'')+t(tag)));
 if(marks.children.length)box.append(marks);
 box.append(el('small',t('商品圖片整理中')));return box;
}
