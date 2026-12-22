// 商品卡片的裁切設定：只影響首頁和商品目錄的卡片，不改原圖、不改商品資料；商品詳情仍顯示完整原圖。
// 用「圖片編號」（檔名前 8 碼）對應，不是商品編號：後台換圖後編號會變，舊設定自動失效，不會裁錯新圖。
// 沒列在這裡的圖片（三列以上的合圖、太糊的圖、剛上架的新圖）一律完整顯示。
// 查還沒設定的商品：node scripts/list-card-crops.mjs
// 每種版型是 [左, 上, 寬]，都是佔原圖的比例；高度由卡片的 4:3 決定。
export const CROP_LAYOUTS={
 pair:[.012,0,.46],      // 左右兩張截圖：取左邊那隻和背景
 pairBar:[.012,.03,.46], // 同上，但最上面有手機狀態列
 single:[.01,.03,.98],   // 一張長截圖
 wide:[0,0,1]            // 兩列以內的套組：整排都留著，只裁掉下方的數值
};
const GROUPS={
 pair:`
  c38efae1 960c67a2 ec809be7 1d5b97d0 096c545e 7e694b67 f22e3841 7aef5520 1e0804a3 866fa44f ca2f4b80 68b4c152 a2de6baf 837a4b15
  c815a384 2503da06 97ed3b6c 4864f9e2 143c834a 4849e8a6 44cfec1d da07bec2 91ff1d19 29d33a45 73df9291 39337834 1aca49cc c3562874
  ec82c314 4add8009 a4b0d52b 38ff52a2 3df538fe 9efa88c8 3db4d57f 82a01b7f d978eacd ed5f4a69 9d7b5550 f5f77050 night-out-london-gengar night-out-london-pikachu
  9244019b 818fa92a b5a24ab0 67eed319 a3cbcfba 9988ae65 f15aebcd baac170a f4e99086 b3fdf356 3d9f9a1f 8358b213 8257f7ae 8f1ce171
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
  365aa506 champion-non-master-bagon champion-non-master-litten champion-non-master-frigibax champion-non-master-raichu champion-non-master-rillaboom`,
 wide:`
  7a0f223a cbe4759d 3aa76f6e 68d01227 a287faba 86096e54 e3300d6e a2b2f74f 6dc852b3 039accea d8ec6bd4 c40f929f ff1c0cf8`
};
// 個別調整
const OWN={
 'adf10043':[.01, .19, .98],
 '0b2c756a':[.05, 0, .38],
 '2acb87a5':[0, .03, 1],
 '9f0a0de4':[0, .05, 1],
 'night-out-london-background':[0, .2, 1],
 'ea6de3ac':[0, 0, .33],
 '6c9a24c9':[0, 0, .33]
};
const CROPS=new Map(Object.entries(OWN));
for(const [layout,ids] of Object.entries(GROUPS))for(const id of ids.trim().split(/\s+/))CROPS.set(id,CROP_LAYOUTS[layout]);
export const cropIds=()=>[...CROPS.keys()];
export function cropKey(path){
 const value=String(path??''),stored=/^[0-9a-f-]{36}\/([0-9a-f]{8})-[0-9a-f-]{27}-thumb\.(?:webp|png)$/i.exec(value);
 return stored?stored[1].toLowerCase():/^assets\/products\/([a-z0-9-]+)\.\w+$/.exec(value)?.[1]??'';
}
export const cropFor=path=>CROPS.get(cropKey(path))??null;
// 把 <img> 包進 4:3 的外框。有設定就放大到寶可夢和背景，沒有就完整顯示。
export function cardFrame(img,path,doc=document){
 const frame=doc.createElement('span'),crop=cropFor(path);frame.className='card-frame'+(crop?' is-cropped':'');
 if(crop){const [x,y,w]=crop;img.style.width=100/w+'%';img.style.transform=`translate(${-x*100}%,${-y*100}%)`}
 img.replaceWith?.(frame);frame.append(img);return frame;
}
