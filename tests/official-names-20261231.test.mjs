import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {searchMatch} from '../storefront-service.mjs';import {backgroundMatch} from '../backgrounds-service.mjs';
import {autoOrder,sortStorefrontManual,seriesKey,keepsPlaceWhenSoldOut} from '../product-sort-groups.mjs';
import {localProductName} from '../product-local-names.mjs';import {localizedDescription} from '../description-en.mjs';import {getSearchSuggestions} from '../search-suggestions.mjs';
// 2026-12-31：商品和背景改用官方名稱。程式先上、資料後改，所以同一批檢查用舊品名和新品名各跑一次。
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),R='supabase/review/product-official-names';
const sql=await read(R+'.sql'),plan=JSON.parse(sql.split('$j$')[1]),M=new Map(plan.map(x=>[x.sku,x]));
const catalog=JSON.parse(await read('tests/fixtures/catalog-snapshot.json')).products,atlas=JSON.parse(await read('data/backgrounds.json')).records;
// 固定樣本和目錄快照無關：不管同步進來的是舊名或新名，兩邊都用清單內容重組。
const as=n=>catalog.map(p=>{const t=M.get(p.sku);return t?{...p,name:t['zh'+n],name_zh:t['zh'+n],name_en:t['en'+n],description:t['d'+n],aliases:t['a'+n],tags:t.shiny?['背景','皮卡丘',...(n?['色違']:[])]:p.tags}:{...p,name_zh:p.name}});
const LISTS=[['舊品名',as(0)],['新品名',as(1)]],champ=plan.filter(x=>x.zh0.includes('冠軍色背')).map(x=>x.sku),ancient=plan.filter(x=>x.zh0.includes('遠古復甦')).map(x=>x.sku);
const find=(list,q)=>list.filter(p=>searchMatch(p,q)).map(p=>p.sku);
test('清單：84 件，冠軍色背 32、遠古復甦 7、人孔蓋 41；只有品名、說明、別名和一個標籤',()=>{
 assert.deepEqual([plan.length,champ.length,ancient.length,plan.filter(x=>x.shiny).length],[84,32,7,41]);
 for(const x of plan){assert.deepEqual(Object.keys(x),['sku','id','zh0','zh1','en0','en1','d0','d1','a0','a1','shiny']);assert.ok(x.zh1.length<=100&&x.en1.length<=100&&x.d1.length<=1000&&x.a1.length<=100,x.sku);
  assert.deepEqual(x.a1.slice(0,x.a0.length),x.a0,x.sku+' 原有別名都保留');assert.equal(new Set(x.a1).size,x.a1.length,x.sku)}
 for(const k of champ){const x=M.get(k);assert.equal(x.zh1,x.zh0.replace('冠軍色背','Champions 聯名色背'));assert.equal(x.en1,x.en0.replace('Champion Background','Pokémon Champions Celebration 2026 Background'));assert.ok(x.a1.includes('冠軍色背')&&x.a1.includes('Champion Background'),k);assert.doesNotMatch(x.d1,/冠軍背景|Champion Background/)}
 for(const k of ancient){assert.ok(M.get(k).zh1.includes('昔日殘影'));assert.ok(M.get(k).a1.includes('遠古復甦'))}
});
for(const [name,list] of LISTS){
 test(name+'：新舊名都搜得到同一批商品',()=>{
  for(const q of ['冠軍色背','冠军色背','Champion Background','Champions 聯名色背','聯名色背','Pokémon Champions','Champions','冠軍背卡','Pokémon Champions Celebration 2026 Background'])for(const k of champ)assert.ok(find(list,q).includes(k),q+' '+k);
  for(const q of ['遠古復甦','远古复苏','昔日殘影','昔日残影','Ancients Recovered'])assert.deepEqual(find(list,q).sort(),ancient,q);
  assert.deepEqual(find(list,'聯名背卡'),[],'泛稱仍只給建議');assert.deepEqual(getSearchSuggestions('聯名背卡',{products:list}),['樂高聯名','Champions 聯名色背']);
  assert.ok(!find(list,'World Championships').some(k=>champ.includes(k)));
 });
 test(name+'：排序、售罄位置都和改名前一樣',()=>{
  const old=LISTS[0][1],ids=l=>l.map(p=>p.sku);assert.deepEqual(ids(autoOrder(list)),ids(autoOrder(old)));
  const sold=l=>l.map(p=>({...p,status:'sold_out'}));assert.deepEqual(ids(sortStorefrontManual(sold(list))),ids(sortStorefrontManual(sold(old))));
  for(const p of list.filter(p=>champ.includes(p.sku)))assert.ok(keepsPlaceWhenSoldOut(p),p.sku);
  assert.equal(new Set(list.filter(p=>ancient.includes(p.sku)).map(p=>seriesKey(p.name))).size,1);assert.equal(seriesKey(list.find(p=>p.sku==='WJ-0064').name),'墨西哥亡靈節');
 });
}
test('圖鑑：新舊名都找得到，不新增背景',()=>{
 const hit=q=>atlas.filter(r=>backgroundMatch(r,q)).map(r=>r.background_id).sort(),A=['BG-0265','BG-0271','BG-0272','BG-0273','BG-0274','BG-0275'];
 for(const q of ['遠古復甦','昔日殘影','Ancients Recovered'])assert.deepEqual(hit(q),A,q);
 for(const q of ['冠軍色背','Champions 聯名色背','Champion Background','Pokémon Champions Celebration 2026 Background','Pokémon Champions 慶祝活動','Pokémon Champions 聯名活動'])assert.deepEqual(hit(q),['BG-0288'],q);
 assert.ok(hit('Pokémon Champions').includes('BG-0288'));assert.equal(atlas.filter(r=>/champions(?!hip)/i.test(r.name_en)).length,1);
});
test('日文、韓文：新英文名讀得通才換，套組維持英文；說明的新句子有英文',()=>{
 const n=k=>M.get(k).en1;
 assert.equal(localProductName(n('WJ-0320'),'ja'),'ガブリアス - 『Pokémon Champions』コラボイベント2026 背景（マスターボール）');assert.equal(localProductName(n('WJ-0369'),'ko'),'라티아스 - 「Pokémon Champions」 콜라보 이벤트 2026 배경');assert.equal(localProductName(n('WJ-0351'),'ja'),'');
 assert.match(localProductName(n('WJ-0064'),'ja'),/^カラカラ - .+（スペシャル背景）$/);
 for(const l of ['en','ja','ko','th','vi','id','es','pt'])for(const k of ['WJ-0080','WJ-0245','WJ-0278','WJ-0320','WJ-0345','WJ-0351','WJ-0368']){const p=as(1).find(p=>p.sku===k),t=localizedDescription(p,l);assert.doesNotMatch(t,/[\u4e00-\u9fff]/,l+' '+k+t);
  if(k==='WJ-0080')assert.equal(t,'Does not include Dragon Ascent.');if(['WJ-0345','WJ-0351','WJ-0368'].includes(k))assert.match(t,/Not in a Master Ball\./)}
});
test('SQL：預檢、套用、核對、重跑、退回；有一件不同就整批不改',async()=>{
 const db=new PGlite(),[pre,ver,back]=await Promise.all(['-precheck','-verify','-rollback'].map(x=>read(R+x+'.sql')));
 await db.exec(`create table products(id uuid primary key,sku text,name_zh text,name_en text,aliases text[],description_public text,public_price_twd int,manual_sort_order int);create table product_categories(id uuid primary key default gen_random_uuid(),name text);create table category_assignments(product_id uuid,category_id uuid,primary key(product_id,category_id));
  create table product_images(id uuid primary key default gen_random_uuid(),product_id uuid,public_path text);create table audit_logs(actor_user_id uuid,entity_type text,entity_id text,action text,reason text,before_data jsonb,after_data jsonb);insert into product_categories(name) values('色違'),('背景')`);
 let i=0;for(const p of as(0)){await db.query('insert into products values($1,$2,$3,$4,$5,$6,$7,$8)',[p.id,p.sku,p.name,p.name_en,p.aliases,p.description,i%7?100+i:null,i++]);await db.query("insert into product_images(product_id,public_path) values($1,'a')",[p.id]);
  for(const t of ['色違','背景'])if(p.tags.includes(t))await db.query('insert into category_assignments select $1,id from product_categories where name=$2',[p.id,t])}
 const all=async()=>JSON.stringify([(await db.query('select * from products order by id')).rows,(await db.query('select * from category_assignments order by 1,2')).rows,(await db.query('select * from product_images order by id')).rows]);
 const run=async s=>(await db.query(s)).rows,bad=r=>r.filter(x=>!x.ok).map(x=>x.item),mark=r=>r.filter(x=>x.item.startsWith('指紋')).map(x=>x.detail),logs=async()=>(await run('select count(*)::int n from audit_logs'))[0].n;
 const start=await all(),p0=await run(pre);assert.deepEqual(bad(p0),[]);assert.ok(bad(await run(ver)).length>=3);
 await db.query("update products set description_public='店主剛改過' where sku='WJ-0390'");const edited=await all();
 await assert.rejects(db.exec(sql),/整批不改：WJ-0390/);await db.exec('rollback');assert.equal(await all(),edited);assert.deepEqual(bad(await run(pre)),['84 件的文字和標籤都是改前內容']);
 await db.query('update products set description_public=$1 where sku=$2',[M.get('WJ-0390').d0,'WJ-0390']);assert.equal(await all(),start);
 await db.exec(sql);const v=await run(ver);assert.deepEqual(bad(v),[]);assert.deepEqual(mark(v),mark(p0));assert.equal(await logs(),84);const done=await all();
 await db.exec(sql);assert.equal(await all(),done);assert.equal(await logs(),84,'重跑不多寫');
 await db.query("update products set name_zh='又改了' where sku='WJ-0278'");await assert.rejects(db.exec(back),/整批不改：WJ-0278/);await db.exec('rollback');await db.query('update products set name_zh=$1 where sku=$2',[M.get('WJ-0278').zh1,'WJ-0278']);
 await db.exec(back);assert.equal(await all(),start);await db.exec(back);assert.equal(await all(),start);assert.deepEqual(bad(await run(pre)),[]);assert.equal(await logs(),168);
 await db.close();
});
test('WJ-0245：括號不重疊，改寫後搜「紅球」仍只命中烈空坐和水水獺',()=>{
 const p=as(1).find(p=>p.sku==='WJ-0245');assert.match(p.description,/（紅白精靈球，Lv\. 15）/);assert.doesNotMatch(p.description,/（[^）]*（/);
 for(const q of ['烈空坐 紅球','水水獺 公 紅球','烈空坐 精靈球','Rayquaza Poke Ball'])assert.ok(searchMatch(p,q),q);
 for(const q of ['烈空坐 水墨 紅球','皮卡丘 紅球'])assert.ok(!searchMatch(p,q),q);
});
