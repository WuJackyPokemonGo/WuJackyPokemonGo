// 把 canonical self-checkout.sql 還原成「海外送單修補前」的樣子，給比對舊修補檔的測試用（之後的修補不算在舊修補檔裡）。
// 依 supabase/review/overseas-orders.sql 的錨點與替換內容反向套用。
export function withoutOverseas(src,patch){
 const v={};for(const m of patch.matchAll(/ (\w\d) text:=\$g\$([\s\S]*?)\$g\$;/g))v[m[1]]=m[2];
 const B=[...patch.matchAll(/\$a\$([\s\S]*?)\$a\$/g)].map(m=>m[1]);
 const back=(now,was)=>{src=src.split(now).join(was)};
 back(B[0],v.m1);back(B[1],v.s1);back(B[2],'');back(B[3],'');back(B[4],v.n1);back(B[5],'');back(B[6],v.g1);back(B[7],v.a7);
 back(v.a0+'got bigint;gap bigint;kind text;expr text;',v.a0);back(B[8],'');back(B[9],'');back(B[10],v.a3);back(B[11],v.a4);back(B[12],'');back(B[13],v.a6);
 const a=src.indexOf('-- 海外幣種（Jacky 12/07）'),b=src.indexOf('-- Which Taiwan payment methods have complete details.');if(a>=0)src=src.slice(0,a)+src.slice(b);
 return src;
}
