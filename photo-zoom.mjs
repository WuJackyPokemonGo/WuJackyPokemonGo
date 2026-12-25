// 商品詳情圖片：點一下放大看，再點一下放到兩倍，可以拖曳細看；關閉後回到原本的位置。
export function initPhotoZoom(doc=document){
 let dialog=null,img=null,scroller=null,close=null;
 const build=()=>{
  dialog=doc.createElement('dialog');dialog.id='photoZoom';dialog.className='photo-zoom';
  close=doc.createElement('button');close.type='button';close.className='btn alt photo-zoom-close';close.onclick=()=>dialog.close();
  scroller=doc.createElement('button');scroller.type='button';scroller.className='photo-zoom-stage';img=doc.createElement('img');scroller.append(img);
  scroller.onclick=e=>{const big=dialog.classList.toggle('is-big');scroller.setAttribute('aria-pressed',String(big));
   if(big){const r=img.getBoundingClientRect(),w=scroller.clientWidth,h=scroller.clientHeight;scroller.scrollLeft=(r.width-w)*(e.clientX?e.clientX/w:.5);scroller.scrollTop=(r.height-h)*(e.clientY?e.clientY/h:.5)}};
  dialog.addEventListener('close',()=>{img.removeAttribute('src')});
  dialog.append(close,scroller);doc.body.append(dialog)};
 return {open({src,alt,closeLabel,zoomLabel}){if(!dialog)build();dialog.classList.remove('is-big');scroller.setAttribute('aria-pressed','false');img.src=src;img.alt=alt;close.textContent=closeLabel;scroller.setAttribute('aria-label',zoomLabel+' · '+alt);dialog.setAttribute('aria-label',alt);dialog.showModal();close.focus()}};
}
