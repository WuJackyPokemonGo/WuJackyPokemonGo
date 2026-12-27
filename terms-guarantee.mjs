// 「色違」標籤算不算保證，以後台正式條款為準：條款有寫才顯示較完整的導讀，沒寫、還沒讀到或讀不到都用中性句。
// 看條文內容，不看版本日期：條款先更新、後更新或退回，頁面都不會比條款多承諾。
// 三句都要有肯定寫法才算：單隻、套組每一隻、「含色違」只保證標明的。提到標籤的句子只要有否定或保留的字眼，就用中性句；看不懂的寫法也一樣。
const RULES=[{split:/[。；\n]/,tag:/色違[」』"”]?\s*標籤/,no:/[不無未沒非否]|除外|例外|除了|可能|僅供/,
 single:/商品標有「色違」標籤者?，(?:同樣|也|均|都)?保證為異色$/,set:/套組.*標有「色違」標籤.*每一隻(?:均|都)保證為異色(?:$|，但說明標示「含色違」)/,part:/標示「含色違」者?，只保證逐隻標明/},
 {split:/[.;\n]/,tag:/shiny["”’']? tag|that tag|tagged/i,no:/\b(?:not?|never|none|neither|nor|cannot|without|unless|except|excluding|may|might|only if|only when)\b|n['’]t\b/i,
 single:/\bitem with the ["“]shiny["”] tag(?: \(色違\))? is (?:also )?guaranteed shiny$/i,set:/\bin a set\b.*\btag\b.*\bevery pokémon is guaranteed shiny$/i,part:/["“]includes shiny["”].*\bonly the pokémon individually marked\b/i}];
export function shinyTagInTerms(terms){return RULES.some(r=>{const lines=String(terms||'').split(r.split).map(l=>l.trim());
 return !lines.some(l=>r.tag.test(l)&&r.no.test(l))&&[r.single,r.set,r.part].every(re=>lines.some(l=>re.test(l)&&!r.no.test(l)))})}
// HTML 的 data-zh／data-en 是中性句，data-tag-zh／data-tag-en 是條款有寫時才用的句子。
export function paintGuarantee(root,terms,zh){const on=shinyTagInTerms(terms);
 for(const e of root.querySelectorAll('[data-tag-zh]'))e.textContent=on?(zh?e.dataset.tagZh:e.dataset.tagEn):(zh?e.dataset.zh:e.dataset.en)}
