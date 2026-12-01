export function imageType(bytes){
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return {mime:'image/jpeg',extension:'jpg'};
 if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return {mime:'image/png',extension:'png'};
 if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return {mime:'image/webp',extension:'webp'};
 throw Error('只支援 JPG、PNG 或 WebP 圖片。');
}
// Browsers whose canvas cannot make WebP (Safari on iPhone) use a small WebAssembly WebP encoder
// (@jsquash/webp 1.5.0 from Google Squoosh, Apache-2.0; Jacky approved 12/01). It is loaded only then,
// from assets/vendor/webp/ on this site; nothing is sent anywhere.
let wasmReady=null;
export async function wasmWebp(canvas,{quality=75,base=document.baseURI,fetchImpl=fetch}={}){
 const [{default:encode,init},{simd}]=await Promise.all([import('@jsquash/webp/encode.js'),import('wasm-feature-detect')]);
 wasmReady??=(async()=>{const file=(await simd())?'webp_enc_simd.wasm':'webp_enc.wasm';const res=await fetchImpl(new URL('assets/vendor/webp/'+file,base));if(!res.ok)throw Error('webp encoder '+res.status);
  await init(await WebAssembly.compile(await res.arrayBuffer()))})().catch(e=>{wasmReady=null;throw e});
 await wasmReady;
 const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
 return new Blob([await encode(data,{quality})],{type:'image/webp'});
}
// Order: the browser's own WebP → the WebAssembly WebP encoder → the browser's PNG (last resort).
export async function encodeThumbnail(canvas,{wasm=wasmWebp}={}){
 const own=mime=>new Promise((resolve,reject)=>{try{canvas.toBlob(resolve,mime,.85)}catch(error){reject(error)}});
 const typed=async blob=>{if(!blob?.size)return null;const actual=imageType(new Uint8Array(await blob.slice(0,12).arrayBuffer()));if(!['image/webp','image/png'].includes(actual.mime))return null;return {blob:blob.type===actual.mime?blob:new Blob([blob],{type:actual.mime}),mime:actual.mime}};
 try{const r=await typed(await own('image/webp'));if(r?.mime==='image/webp')return r.blob}catch{/* no WebP from the canvas */}
 try{const r=await typed(await wasm(canvas));if(r?.mime==='image/webp')return r.blob}catch{/* encoder unavailable: PNG below */}
 try{const r=await typed(await own('image/png'));if(r)return r.blob}catch{}
 throw Error('圖片縮圖產生失敗，請重新選取圖片後再試。');
}
// One light copy is stored per image (Jacky, 12/01): longest side 800 px or less, aimed at 100 KB or less.
// Browsers that encode WebP get a light WebP; Safari can only encode PNG, so it keeps shrinking toward a light file.
export const THUMBNAIL_TARGET_BYTES=100*1024,THUMBNAIL_MIN_EDGE=480,THUMBNAIL_MAX_EDGE=800;
export async function createThumbnail(img,{createCanvas=()=>document.createElement('canvas'),encode=encodeThumbnail}={}){
 const canvas=createCanvas();let limit=THUMBNAIL_MAX_EDGE;
 for(let attempt=0;attempt<7;attempt++){
  const scale=Math.min(1,limit/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const context=canvas.getContext('2d');if(!context)throw Error('此瀏覽器暫時無法處理圖片，請重新開啟後台後再試。');context.drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await encode(canvas);if(blob.size<=THUMBNAIL_TARGET_BYTES||(limit<=THUMBNAIL_MIN_EDGE&&blob.size<=2*1024*1024))return blob;limit=Math.max(1,Math.floor(limit*.8));
 }
 throw Error('圖片縮圖仍超過 2 MB，請選擇較小的圖片後再試。');
}
export async function prepareImage(file){
 if(!file||!file.size||file.size>10*1024*1024)throw Error('圖片需介於 1 byte 至 10 MB。');
 const type=imageType(new Uint8Array(await file.slice(0,12).arrayBuffer()));
 if(file.type&&file.type!==type.mime)throw Error('圖片格式與檔案類型不一致，請重新匯出圖片。');
 const url=URL.createObjectURL(file),img=new Image();
 try{img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error('圖片尺寸過大或無法解碼。');
 const thumbnail=await createThumbnail(img);
 // The large original is not uploaded any more: the light copy is the stored image (original and thumbnail).
 return {original:null,thumbnail,extension:type.extension};
 }finally{URL.revokeObjectURL(url)}
}
