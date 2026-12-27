// 結帳頁開著時後台換了條款版本：重讀新條款、重新勾選後才能再送。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {page,settle} from './checkout-page-harness.mjs';
import {shinyTagInTerms,paintGuarantee} from '../terms-guarantee.mjs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const terms=v=>({terms_version:v,terms_zh:`1. 條款 ${v}\n2. 第二條`,terms_en:`1. Terms ${v}\n2. Second`});
const publish=(p,v,seen=v)=>{p.server.terms=v;p.server.config=seen==='down'?'down':terms(seen)};
const creates=p=>p.server.calls.filter(c=>c.action==='create'),box=p=>p.$('orderForm').accepted_terms;
const notice=p=>p.made.find(e=>e.className==='terms-notice'),reload=async p=>{notice(p).children[1].onclick();await settle()};
const agree=p=>{box(p).checked=true;box(p).onchange()};
const again=async p=>{p.$('orderForm').onsubmit({preventDefault(){}});await settle();p.$('emailOk').onclick();await settle()};
const kept=(p,member)=>{const f=p.$('orderForm');assert.equal(f.line_name.value,member?'甲會員':'訪客');assert.equal(f.email.value,member?'buyer@example.test':'g@example.test');assert.match(p.$('items').textContent,/測試商品/)};

for(const member of [true,false])for(const method of ['bank','linepay','p8591','payme'])test(`條款換版：看新條款、重新勾選後送出新版本，只有一張單・${member?'會員':'訪客'}・${method}`,async()=>{
 const p=await page({shop:true,member,method,wanted:false});publish(p,'v2');await p.place();
 assert.equal(creates(p).length,1,'不自動重送');assert.equal(box(p).checked,false,'不代勾');assert.match(p.$('terms').textContent,/條款 v2/);assert.match(notice(p).textContent,/重新勾選同意/);assert.ok(p.$('result').hidden);kept(p,member);
 agree(p);await again(p);
 const [a,b]=creates(p);assert.equal(creates(p).length,2);assert.deepEqual([a.payload.terms_version,b.payload.terms_version],['t','v2']);
 assert.equal(b.payload.payment_method,a.payload.payment_method,'付款方式留著');assert.deepEqual(b.payload.items,a.payload.items);assert.equal(b.payload.p8591_member,a.payload.p8591_member);assert.ok(!p.$('result').hidden,'第二次成立');
});
test('連續換兩次版本：每次都要重新看、重新勾，最後送出的是最新版',async()=>{
 const p=await page({shop:true});publish(p,'v2');await p.place();agree(p);publish(p,'v3');await again(p);
 assert.equal(box(p).checked,false);assert.match(p.$('terms').textContent,/條款 v3/);agree(p);await again(p);
 assert.deepEqual(creates(p).map(c=>c.payload.terms_version),['t','v2','v3']);assert.ok(!p.$('result').hidden);
});
for(const [name,seen,word] of [['讀不到','down',/讀不到最新版本/],['讀到的還是舊版','t',/還是舊版本/]])test(`條款換版但${name}：說明原因、不能勾也不能送；重新載入成功後才開放`,async()=>{
 const p=await page({shop:true});publish(p,'v2',seen);await p.place();
 assert.match(notice(p).textContent,word);assert.ok(box(p).disabled&&!box(p).checked&&p.$('submit').disabled);assert.doesNotMatch(p.$('terms').textContent,/測試/,'舊條款不再當成現行條款');
 p.speak('en');assert.match(notice(p).textContent,/Reload terms/);p.speak('zh');assert.ok(p.$('submit').disabled,'切換語言不會放行');
 await reload(p);assert.ok(p.$('submit').disabled);assert.equal(creates(p).length,1);
 publish(p,'v2');await reload(p);assert.ok(!box(p).disabled&&!box(p).checked);assert.match(p.$('terms').textContent,/條款 v2/);kept(p,false);
 agree(p);assert.ok(notice(p).hidden,'勾選後說明收起');await again(p);assert.deepEqual(creates(p).map(c=>c.payload.terms_version),['t','v2']);
});
test('換版同時暫停下單：不開放重送',async()=>{const p=await page({shop:true});publish(p,'v2');p.server.config.enabled=false;await p.place();agree(p);assert.ok(p.$('submit').disabled);assert.match(p.$('message').textContent,/暫停|關閉|暫不/)});
test('換版同時關閉訪客下單：請客人登入，欄位和勾選都鎖住',async()=>{const p=await page({shop:true});publish(p,'v2');p.server.config.allow_guest_checkout=false;await p.place();assert.ok(p.$('submit').disabled&&!p.$('signInNotice').hidden);assert.match(p.$('signInText').textContent,/註冊或登入/)});
test('其他拒絕原因不受影響：不重讀條款、勾選保留',async()=>{const p=await page({shop:true});p.server.create='price_changed';await p.place();assert.equal(notice(p),undefined);assert.ok(box(p).checked)});

const NEW_ZH='3. 商品保證｜標示 Shiny、異色、色違或 Shundo，保證為異色；商品標有「色違」標籤者，同樣保證為異色；套組、同帳商品或組合包標有「色違」標籤或標示「全色違」者，內含每一隻均保證為異色，但說明標示「含色違」者，只保證逐隻標明的寶可夢為異色。';
const NEW_EN='3. Guarantee | An item with the "Shiny" tag (色違) is also guaranteed shiny. In a set with that tag, every Pokémon is guaranteed shiny; if the description says "includes shiny" (含色違), only the Pokémon individually marked as shiny are.';
const OLD_ZH='3. 商品保證｜標示 Shiny、異色或 Shundo，保證為異色。',OLD_EN='3. Guarantee | "Shiny" or "Shundo": guaranteed shiny.';
test('色違標籤的導讀看條文內容：新條款才顯示，舊條款、讀不到、否定句都用中性句',()=>{
 for(const t of [NEW_ZH,NEW_EN])assert.ok(shinyTagInTerms(t));
 for(const t of [OLD_ZH,OLD_EN,null,false,'',NEW_ZH.replace('同樣保證為異色','不保證為異色').replace('標有「色違」標籤或標示',''),NEW_EN.replace('is also guaranteed','is not guaranteed'),'3. 標示「含色違」者，只保證逐隻標明的。'])assert.ok(!shinyTagInTerms(t),String(t));
 const e={dataset:{zh:'中性',en:'neutral',tagZh:'標籤',tagEn:'tag'}},root={querySelectorAll:()=>[e]};
 for(const [t,zh,want] of [[NEW_ZH,true,'標籤'],[OLD_ZH,true,'中性'],[NEW_EN,false,'tag'],[OLD_EN,false,'neutral'],[null,true,'中性']]){paintGuarantee(root,t,zh);assert.equal(e.textContent,want)}
});
test('HTML 預設就是中性句：程式沒跑、條款沒讀到都不會多承諾；三頁都一樣',()=>{
 for(const f of ['guide.html','checkout.html','checkout-review.html']){const m=src(f).match(/<(?:p|li) data-zh="([^"]*)" data-en="([^"]*)" data-tag-zh="([^"]*)" data-tag-en="([^"]*)">([^<]*)</);assert.ok(m,f);
  assert.equal(m[5],m[1]);assert.doesNotMatch(m[1]+m[2],/標籤|tag/i,f);assert.match(m[3],/色違」?標籤/);assert.match(m[4],/Shiny tag/)}
 assert.match(src('guide.html'),/data-zh="保證範圍以下方條款為準。"/);
 assert.doesNotMatch(src('terms-guarantee.mjs'),/\d{4}-\d{2}-\d{2}/,'不寫死版本日期');assert.doesNotMatch(src('terms-guarantee.mjs'),/\(\?<[!=]/,'舊版 Safari 讀不懂 lookbehind');
});
test('購買須知：付款警告寫明海外付款例外，原本的提醒保留',()=>{const g=src('guide.html');
 assert.match(g,/data-zh="⚠️ 收款帳號只會顯示[^"]*都不要轉帳。海外付款例外：[^"]*官方 LINE 核對報價。"/);assert.match(g,/private message\. Overseas payments are the exception:[^"]*official LINE before you pay\."/);
 assert.match(g,/港幣、人民幣、令吉、美元：依本店透過官方 LINE 送出的報價付款/);
});
test('不開放訪客時，未登入的條款勾選框維持鎖住',async()=>{const p=await page({shop:true,guest:false});assert.ok(box(p).disabled);p.speak('en');assert.ok(box(p).disabled)});
