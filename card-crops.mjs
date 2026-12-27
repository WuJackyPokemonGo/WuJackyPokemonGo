// 商品卡片的裁切設定：只影響首頁和商品目錄的卡片，不改原圖、不改商品資料；商品詳情仍顯示完整原圖。
// 用「圖片編號」（檔名前 8 碼）對應，不是商品編號：後台換圖後編號會變，舊設定自動失效，不會裁錯新圖。
// 套組合圖改用拼貼（SET_TILES）。沒列在這裡的圖片（太糊的圖、剛上架的新圖）一律完整顯示。
// 查還沒設定的商品：node scripts/list-card-crops.mjs
// 每種版型是 [左, 上, 寬]，都是佔原圖的比例；高度由卡片的 4:3 決定。
export const CROP_LAYOUTS={
 pair:[.012,0,.46],      // 左右兩張截圖：取左邊那隻和背景
 pairBar:[.012,.03,.46], // 同上，但最上面有手機狀態列
 single:[.01,.03,.98]    // 一張長截圖
};
const GROUPS={
 pair:`
  c38efae1 960c67a2 ec809be7 1d5b97d0 096c545e 7e694b67 f22e3841 7aef5520 1e0804a3 866fa44f ca2f4b80 68b4c152 a2de6baf 837a4b15
  c815a384 2503da06 97ed3b6c 4864f9e2 143c834a 4849e8a6 44cfec1d da07bec2 91ff1d19 29d33a45 73df9291 39337834 1aca49cc c3562874
  ec82c314 4add8009 a4b0d52b 38ff52a2 3df538fe 9efa88c8 3db4d57f 82a01b7f d978eacd ed5f4a69 9d7b5550 f5f77050 night-out-london-gengar night-out-london-pikachu
  9244019b 818fa92a b5a24ab0 67eed319 a3cbcfba f15aebcd baac170a f4e99086 b3fdf356 3d9f9a1f 8358b213 8257f7ae 8f1ce171
  817556c0 07cfc048 889a5ce4 d105b55b f4fc35b7 8437db8c b7354e19 890f7997 0ac28e96 da7d658a 1e926adb eb3ca47a 391881e7 dba2818e
  2217427e 8dbd1d5c 8cdc175e 9eb1031b 1b4c8fca f06c5c00 7725e089 4ca39460 3ac8b88d e8c542e0 f9993c7b eb584554 6e406d2c c5942343
  72d4cdf8 29ead533 1a2eff8c 17727cbb d8f8bc0e 68f54727 d14e94f5 b6cfa713 94ae949e 18421ed3 1b584faf 1ca22546 ea5ddd45 589a965c
  3386576c b279bb7b a5372d84 46143a07 68018c98 44433e85 79d36e22 35208847 626c8074 092f2f4a cc42f785 e8a526cc 0dab4e66 a17d5510
  9a4f0b70 bf42a7ce 694c0a7c c05b8106 3ab9f99f 1ee2d891 bbdf2019 564cb3d6 bc0edf11 05300d17 7ebaabdc 850243ba ccaff30d db0a566e
  9e146fcf f552ee46 cc461c54 81ced510 847cb0b3 351388e5 b0334988 5cffc95a 23fc204a 257b2ed6 7d42238a nfl-cardinals-2026-pikachu champion-garchomp-master-ball champion-rillaboom-master-ball
  champion-raichu-master-ball champion-regidrago champion-frigibax-master-ball champion-litten-master-ball champion-bagon-master-ball champion-garchomp champion-regidrago-master-ball npb-2026-0142-pikachu npb-2026-0143-pikachu npb-2026-0134-pikachu npb-2026-0135-pikachu delightful-days-inteleon-gigantamax delightful-days-cinderace-gigantamax delightful-days-rillaboom-gigantamax
  mega-mewtwo-special-background 27cba9b4 3ad228d6 417ccbcf dbd0507b 3ea93e79 e7897736 539496ca db023b44 a67424e3 594f7054 c6758f57 de0f2c2a c75cfe35
  ff66089a c80779f0 59094723 9f86933e b88d2154 bbbe865b 329fe330 2bbaf4ae e04b43db`,
 pairBar:`
  3469700d npb-2026-0125-pikachu npb-2026-0127-pikachu npb-2026-0126-pikachu npb-2026-0128-pikachu npb-2026-0129-pikachu npb-2026-0130-pikachu npb-2026-0131-pikachu npb-2026-0133-pikachu npb-2026-0132-pikachu`,
 single:`
  cd852acd 31273432 4a1d4409 580305a6 3b12b771 a35a715d ea36bc1a 7fd1bb20 b1153312 a3ff9819 327f3062 4390409c cee666e4 e9260671
  81546113 88f97060 7683bb70 84a11ab2 50923582 c6e3b2c1 cb015292 8762db0a b0616d49 9422aff9 5d05c4b2 a5ace620 e78d4fb2 7cd5c3e3
  365aa506 champion-non-master-bagon champion-non-master-litten champion-non-master-frigibax champion-non-master-raichu champion-non-master-rillaboom`
};
// 個別調整
const OWN={
 'adf10043':[.01, .19, .98],
 '2acb87a5':[0, .03, 1],
 '9f0a0de4':[0, .05, 1],
 'night-out-london-background':[0, .2, 1],
 'ea6de3ac':[0, 0, .33],
 '6c9a24c9':[0, 0, .33]
};
const CROPS=new Map(Object.entries(OWN));
for(const [layout,ids] of Object.entries(GROUPS))for(const id of ids.trim().split(/\s+/))CROPS.set(id,CROP_LAYOUTS[layout]);
// 套組合圖：從原圖每一格挑出「寶可夢和背景」那一塊重新拼貼，不留白色資訊卡。
// from：原圖有幾欄幾列；h：每格要取的高度（佔原圖比例）；cells：不規則時直接列 [左, 上, 寬, 高]；to：卡片上排成幾欄幾列。
// 格子放不下時只放前幾格，實際隻數由卡片上的件數標示說明。
const grid=(cols,rows,h,to)=>({cells:Array.from({length:cols*rows},(_,i)=>[(i%cols)/cols,Math.floor(i/cols)/rows,1/cols,h]),to});
const SET_TILES={
 'c40f929f':grid(4,2,.17,[4,2]),'ff1c0cf8':grid(4,2,.17,[4,2]),'68d01227':grid(4,2,.175,[4,2]),
 'd8ec6bd4':grid(3,2,.25,[3,2]),'039accea':grid(3,2,.25,[3,2]),'7a0f223a':grid(3,2,.245,[3,2]),
 '6dc852b3':grid(3,2,.26,[3,2]),'cbe4759d':grid(3,2,.25,[3,2]),'e3300d6e':grid(3,2,.26,[3,2]),
 '86096e54':grid(3,1,.35,[3,1]),'a287faba':grid(3,1,.35,[3,1]),
 '9988ae65':grid(2,1,.36,[2,1]),'0b2c756a':grid(2,1,.32,[2,1]),
 'a2b2f74f':grid(2,2,.36,[2,2]),'cd19ed73':grid(2,2,.155,[2,2]),'df85fa22':grid(2,2,.165,[2,2]),
 '3aa76f6e':{cells:[...grid(4,2,.17).cells.slice(0,3),...grid(4,2,.17).cells.slice(4,7)],to:[3,2]},
 '61ab5d27':grid(4,3,.1,[4,2]),'9d287611':grid(6,3,.115,[4,2]),'76806a0c':grid(9,3,.085,[4,2]),
 'b20b93ce':{cells:[[0,0,.25,.35],...[0,.5].flatMap(y=>[.25,.5,.75].map(x=>[x,y,.25,.17])).slice(0,5)],to:[3,2]},
 'a2e7dd48':{cells:[[0,0,.25,.34],[.5,0,.25,.17],[.25,.5,.25,.17],[.5,.5,.25,.17]],to:[2,2]},
 '3eba8270':{cells:[[0,0,.25,.36],[.25,0,.25,.17],[.5,0,.25,.17],[.75,0,.25,.17],[.25,.5,.25,.17],[.5,.5,.25,.17]],to:[3,2]}
};
export const setIds=()=>Object.keys(SET_TILES);
export const setTilesFor=path=>SET_TILES[cropKey(path)]??null;
// 一格要顯示的範圍：填滿格子、保持比例，左右置中；太高時留下方（寶可夢站的位置）。回傳 [左, 上, 寬, 高]。
export const TILES_HEIGHT=.78; // 手機：拼貼佔卡片圖片的高度，下面留給件數標示（showcase.css 同一個數字）。761px 以上填滿整張圖。
export function fitTile([x,y,w,h],[cols,rows],imageRatio,height=TILES_HEIGHT){
 const want=(4/cols)/(3*height/rows),have=w*imageRatio/h;
 if(have>want){const nw=w*want/have;return [x+(w-nw)/2,y,nw,h]}
 const nh=h*have/want;return [x,y+(h-nh),w,nh];
}
export const cropIds=()=>[...CROPS.keys()];
export function cropKey(path){
 const value=String(path??''),stored=/^[0-9a-f-]{36}\/([0-9a-f]{8})-[0-9a-f-]{27}-thumb\.(?:webp|png)$/i.exec(value);
 return stored?stored[1].toLowerCase():/^assets\/products\/([a-z0-9-]+)\.\w+$/.exec(value)?.[1]??'';
}
export const cropFor=path=>CROPS.get(cropKey(path))??null;
// 把 <img> 包進 4:3 的外框：套組拼貼、單品放大，沒有設定就完整顯示。
export function cardFrame(img,path,doc=document){
 const frame=doc.createElement('span'),crop=cropFor(path),set=setTilesFor(path);frame.className='card-frame'+(set?' is-set':crop?' is-cropped':'');
 if(set)img.addEventListener('load',()=>paintTiles(frame,img,set,doc));
 else if(crop){const [x,y,w]=crop;img.style.width=100/w+'%';img.style.transform=`translate(${-x*100}%,${-y*100}%)`}
 img.replaceWith?.(frame);frame.append(img);return frame;
}
function paintTiles(frame,img,{cells,to},doc){
 frame.querySelector('.set-tiles')?.remove();
 const box=doc.createElement('span'),[cols,rows]=to,ratio=img.naturalWidth/img.naturalHeight,pct=(a,b)=>b>=1?'0%':a/(1-b)*100+'%';
 box.className='set-tiles';box.setAttribute('aria-hidden','true');box.style.gridTemplate=`repeat(${rows},1fr) / repeat(${cols},1fr)`;
 box.style.setProperty('--photo',`url("${img.currentSrc||img.src}")`);
 for(const cell of cells.slice(0,cols*rows)){
  const tile=doc.createElement('i');
  for(const [name,height] of [['',TILES_HEIGHT],['-full',1]]){const [x,y,w,h]=fitTile(cell,to,ratio,height);tile.style.setProperty('--size'+name,`${100/w}% ${100/h}%`);tile.style.setProperty('--at'+name,`${pct(x,w)} ${pct(y,h)}`)}
  box.append(tile);
 }
 frame.append(box);
}
