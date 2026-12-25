// 卡片進場動畫只在結果真的換了才播：定期刷新庫存、切換語言會重建同一批卡片，不能每次都再彈一次。
const last=new WeakMap();
export function markEntrance(grid,ids){
 const key=ids.slice(0,8).join(' ');
 grid.classList.toggle('cards-in',last.get(grid)!==key);
 last.set(grid,key);
}
