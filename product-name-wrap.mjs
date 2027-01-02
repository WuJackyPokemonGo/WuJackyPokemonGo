// 商品名稱裡的短括號（例如「（大師球）」）不從中間斷行，避免小螢幕最後一行只剩「球）」（Duet 第 16 題，12/22）。
// 只加不換行的 <span>，文字內容不變。太長的括號照舊換行，窄卡片才不會超出邊界。
// 只處理中文全形括號：英文 (Master Ball) 本來就在空格斷行，整組換行反而會在首頁兩行截斷時整個看不到。
const GROUP=/（[^（）]*）/g,MAX_WIDTH=14; // 全形字算 2、半形字算 1；14 ≒ 7 個中文字
const textWidth=s=>[...s].reduce((n,c)=>n+(c.codePointAt(0)>0x2e7f?2:1),0);
export function nameParts(text){
 const s=String(text??''),parts=[];let last=0;
 for(const m of s.matchAll(GROUP)){
  // 太長但有「・」分段（例如「（XS・母・大師球）」）：只保護最後一段，避免又剩「球）」。
  const long=textWidth(m[0])>MAX_WIDTH,cut=long?m[0].lastIndexOf('・')+1:0;
  if(long&&(!cut||textWidth(m[0].slice(cut))>MAX_WIDTH))continue;
  const start=m.index+cut,end=m.index+m[0].length;
  if(start>last)parts.push({text:s.slice(last,start),keep:false});
  parts.push({text:s.slice(start,end),keep:true});last=end;
 }
 if(last<s.length)parts.push({text:s.slice(last),keep:false});
 return parts.flatMap(part=>part.keep?part:splitPlace(part.text));
}
function splitPlace(text){
 const parts=[]; let last=0;
 for(const m of text.matchAll(/舊金山/g)){
  if(m.index>last)parts.push({text:text.slice(last,m.index),keep:false});
  parts.push({text:m[0],keep:true,place:true});
  last=m.index+m[0].length;
 }
 if(last<text.length)parts.push({text:text.slice(last),keep:false});
 return parts.length?parts:[{text,keep:false}];
}
export function setProductName(host,text){
 host.replaceChildren(...nameParts(text).map(p=>{if(!p.keep)return p.text;const n=document.createElement('span');n.className=p.place?'name-keep name-place':'name-keep';n.textContent=p.text;return n}));
 return host;
}
