// Home-page badge 「⭐ 350+ 件商品 · 283 筆背景紀錄」. Shared by landing.mjs (live update, any language) and
// scripts/stamp-hero-counts.mjs, which writes the same numbers into index.html so the first paint is already right
// (Jacky 12/11: the badge used to show the old 200+ / 285 and change a few seconds later).
// Products are rounded down to the nearest 50 (222 → 200+), so the headline stays true while stock moves.
export const productCountLabel=n=>n>=50?Math.floor(n/50)*50+'+':String(n);
export function heroCountParts({products=null,backgrounds=null},t=s=>s){
 const parts=[];
 if(Number.isInteger(products)&&products>=0)parts.push(t('{n} 件商品').replace('{n}',productCountLabel(products)));
 if(Number.isInteger(backgrounds)&&backgrounds>=0)parts.push(t('{n} 筆背景紀錄').replace('{n}',backgrounds));
 return parts;
}
export const heroCountText=(counts,t)=>{const parts=heroCountParts(counts,t);return parts.length?'⭐ '+parts.join(' · '):''};
