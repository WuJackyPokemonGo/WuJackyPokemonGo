// 世界地圖的光點：把 data/world-land.json 的陸地輪廓換成等距小點（Natural Earth，公有領域），存成 data/world-dots.json。
// 輪廓很少變，平常不用跑；改了 world-land.json 才執行：node scripts/build-world-dots.mjs
import {readFileSync,writeFileSync} from 'node:fs';
export const STEP=5;
export function landRings(path){return path.split('M').filter(Boolean).map(r=>r.replace(/Z/g,'').split('L').map(p=>p.split(',').map(Number)))}
const inside=(ring,x,y)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [ax,ay]=ring[i],[bx,by]=ring[j];if(ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit}return hit};
// 隔列錯開半格；一筆路徑畫完所有點（h0 加圓頭線），不會多出幾千個元素
export function landDots(path,{width=820,height=390,step=STEP}={}){
 const rings=landRings(path);let d='',count=0;
 for(let row=0,y=step/2;y<height;y+=step,row++)for(let x=row%2?step:step/2;x<width;x+=step){let on=false;for(const ring of rings)if(inside(ring,x,y))on=!on;if(on){d+=`M${x} ${y}h0`;count++}}
 return {d,count};
}
if(import.meta.url===`file://${process.argv[1]}`){
 const url=f=>new URL('../data/'+f,import.meta.url),land=JSON.parse(readFileSync(url('world-land.json'),'utf8')),{d,count}=landDots(land.land);
 writeFileSync(url('world-dots.json'),JSON.stringify({source:land.source,source_url:land.source_url,viewBox:land.viewBox,step:STEP,count,dots:d})+'\n');console.log(`${count} dots`);
}
