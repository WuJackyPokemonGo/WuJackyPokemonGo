// 「色違」標籤算不算保證，以後台正式條款為準：條款有寫才顯示較完整的導讀，沒寫、還沒讀到或讀不到都用中性句。
// 看條文內容，不看版本日期：條款先更新、後更新或退回，頁面都不會比條款多承諾。
export function shinyTagInTerms(terms){const t=String(terms||'');
 return /標有「色違」標籤[^。；不]*保證為異色/.test(t)&&/標示「含色違」[^。；]*只保證/.test(t)
  ||/shiny["”’']? tag[^.;]* is (?:also )?guaranteed shiny/i.test(t)&&/includes shiny["”’']?[^.;]*\bonly\b/i.test(t)}
// HTML 的 data-zh／data-en 是中性句，data-tag-zh／data-tag-en 是條款有寫時才用的句子。
export function paintGuarantee(root,terms,zh){const on=shinyTagInTerms(terms);
 for(const e of root.querySelectorAll('[data-tag-zh]'))e.textContent=on?(zh?e.dataset.tagZh:e.dataset.tagEn):(zh?e.dataset.zh:e.dataset.en)}
