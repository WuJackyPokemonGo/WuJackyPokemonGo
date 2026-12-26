// 首頁分層場景：大字在地球後面，八張背景卡繞著地球轉；捲動時前面的卡片放大飛過。
// 減少動態或省流量時不啟動，畫面停在 showcase.css 寫好的完整靜態排列。
export const CARD_COUNT=8,TURN_MS=26000;
// turn：繞行角度（圈）；lift：捲動進度 0–1；tall：卡片高度佔場景高度的比例。x、y 以場景寬、高的一半為單位。
// 卡片放大時下緣不超出場景，不會蓋到下面的標題和購買按鈕。
export function cardPose(index,turn=0,lift=0,tall=.3){
 const a=(index/CARD_COUNT+turn)*Math.PI*2,depth=Math.sin(a),front=depth>=0,near=(depth+1)/2,fly=front?lift*lift*depth:0,scale=.52+near*.48+fly*2.6;
 return {x:Math.cos(a)*(.8+lift*.35),y:Math.min(.2+depth*.3+lift*depth*.25,.97-tall*scale),scale,tilt:Math.cos(a)*-9,front,opacity:front?1-Math.max(0,fly-.55)*2:.55+near*.6};
}
export function initHeroScene(scene,{win=window,doc=document}={}){
 if(!scene)return null;
 const cards=[...scene.querySelectorAll('.scene-card')],motion=win.matchMedia('(prefers-reduced-motion: reduce)'),calm=()=>motion.matches||!!win.navigator.connection?.saveData;
 let frame=0,last=0,turn=0,seen=true,w=0,h=0,tall=.3;
 const measure=()=>{w=scene.clientWidth/2;h=scene.clientHeight/2;tall=(cards[0]?.offsetHeight||0)/(h*2||1)};
 const paint=now=>{
  frame=0;if(calm()||!seen||doc.hidden)return;
  turn+=last?Math.min(now-last,100)/TURN_MS:0;last=now;
  const lift=Math.min(1,Math.max(0,win.scrollY/(h*2||1)));
  cards.forEach((card,i)=>{const p=cardPose(i,turn,lift,tall),s=card.style;s.transform=`translate(-50%,-50%) translate(${(p.x*w).toFixed(1)}px,${(p.y*h).toFixed(1)}px) rotate(${p.tilt.toFixed(1)}deg) scale(${p.scale.toFixed(3)})`;s.opacity=Math.max(0,Math.min(1,p.opacity)).toFixed(2);s.zIndex=p.front?3:1});
  frame=win.requestAnimationFrame(paint);
 };
 const apply=()=>{win.cancelAnimationFrame(frame);frame=0;last=0;scene.classList.toggle('is-live',!calm());if(calm())for(const c of cards)c.removeAttribute('style');else{measure();frame=win.requestAnimationFrame(paint)}};
 motion.addEventListener?.('change',apply);win.addEventListener('resize',measure);doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)apply()});
 // 離開畫面就停，不耗電
 if(typeof win.IntersectionObserver==='function')new win.IntersectionObserver(list=>{const on=list.at(-1).isIntersecting;if(on!==seen){seen=on;if(on)apply()}},{rootMargin:'120px 0px'}).observe(scene);
 apply();return {apply};
}
