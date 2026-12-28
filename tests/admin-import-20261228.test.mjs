// 後台：CSV 重複匯入提示、圖片重試不多出一張、價格與付款期限的邊界（假資料，不連任何資料庫）。
import test from 'node:test';import assert from 'node:assert/strict';
import {planImport,exportCSV,importRows} from '../csv-import.mjs';
import {createCatalogService} from '../catalog-service.mjs';
import {itemState,payPhase,orderAsShown} from '../checkout-service.mjs';
import {moreNote} from '../checkout-admin-ui.mjs';
const cats=[{id:'c1',name:'異色'},{id:'c2',name:'背景'}],HEAD='schema_version,name_zh,name_en,aliases,public_price_twd,tag_names';
const existing=(o={})=>({id:'11111111-1111-4111-8111-111111111111',sku:'WJ-0002',name_zh:'皮卡丘',name_en:'Pikachu',aliases:['電氣鼠'],description_public:'',publication_status:'draft',supply_status:'inquiry_only',public_price_twd:120,manual_sort_order:0,low_stock_threshold:3,pokedex_number:null,pokedex_numbers:[],first_stocked_at:null,updated_at:'2026-12-28T00:00:00Z',is_live:false,category_assignments:[{category_id:'c2'},{category_id:'c1'}],...o});
const line=(name='皮卡丘',price=120)=>`\n1,${name},Pikachu,"[""電氣鼠""]",${price},"[""異色"",""背景""]"`;
const names=rows=>rows.map(r=>r.values.name_zh);
test('CSV 重匯：和現有商品內容相同的新增列標出編號，沒勾選就不匯入',()=>{
 const p=planImport(HEAD+line()+line('小火龍'),[existing()],cats);assert.deepEqual(p.errors,[]);
 assert.deepEqual(p.entries.map(e=>e.duplicate??null),[{sku:'WJ-0002',name:'皮卡丘'},null]);assert.equal(p.duplicates,1);
 assert.deepEqual(names(p.payload.rows),['小火龍'],'預設不匯入可能重複的列');
 assert.deepEqual(names(importRows(p,new Set())),['小火龍']);assert.deepEqual(names(importRows(p,new Set([2]))),['皮卡丘','小火龍']);
});
test('CSV 重匯：入庫日期由系統補上不算不同；現有商品沒有編號也認得出來',()=>{
 assert.equal(planImport(HEAD+line(),[existing({first_stocked_at:'2026-12-27T03:00:00Z'})],cats).duplicates,1);
 const p=planImport(HEAD+line(),[existing({sku:null})],cats);assert.deepEqual(p.entries[0].duplicate,{sku:'',name:'皮卡丘'});
 const dated=HEAD.replace('tag_names','first_stocked_at');assert.equal(planImport(dated+'\n1,皮卡丘,Pikachu,"[""電氣鼠""]",120,2026-12-01',[existing({first_stocked_at:'2026-12-27T03:00:00Z',category_assignments:[]})],cats).duplicates,0,'自己填了不同日期就是不同內容');
});
test('CSV：同一份檔案裡內容相同的列，第一列照常，後面的要勾選；和更新列相同也算',()=>{
 const p=planImport(HEAD+line()+line('小火龍')+line(),[],cats);assert.deepEqual(p.entries.map(e=>e.duplicate??null),[null,null,{line:2}]);assert.deepEqual(names(p.payload.rows),['皮卡丘','小火龍']);
 const file='schema_version,product_id,name_zh\n1,11111111-1111-4111-8111-111111111111,新名稱\n1,,新名稱',old=existing({name_en:'',aliases:[],public_price_twd:null,category_assignments:[]});
 for(const text of [file,file.split('\n').toSpliced(1,2,...file.split('\n').slice(1).reverse()).join('\n')]){const u=planImport(text,[old],cats);assert.equal(u.duplicates,1);assert.deepEqual(u.payload.rows.map(r=>r.expected?.id??null),[old.id])}
});
test('CSV：只有名稱相同時只提醒、不擋；更新和略過的列不受影響',()=>{
 const p=planImport(HEAD+line('皮卡丘',150)+line('皮卡丘',160),[existing()],cats);assert.equal(p.duplicates,0);assert.equal(p.payload.rows.length,2);
 assert.deepEqual(p.entries.map(e=>e.sameName),[['WJ-0002'],['WJ-0002','第 2 列']]);
 const same=planImport(exportCSV([existing()],cats),[existing()],cats);assert.equal(same.skipped,1);assert.equal(same.duplicates,0);assert.equal(same.entries[0].sameName,undefined);
});
// 圖片：假的儲存空間和圖片索引
const png=(n=1)=>new Blob([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,n])],{type:'image/png'}),shot=(n=1)=>({original:null,thumbnail:png(n),extension:'png',alt:'圖'});
function storage(){const files=new Map(),rows=new Map(),s={files,rows,lose:null,fail:null,removed:0},lost={message:'TypeError: Failed to fetch',code:''};
 const hit=k=>{if(s.fail===k){s.fail=null;return 'fail'}if(s.lose===k){s.lose=null;return 'lose'}return ''};
 s.client={storage:{from:()=>({upload:async(path,blob)=>{const h=hit('upload');if(h==='fail')return {data:null,error:lost};if(files.has(path))return {data:null,error:{statusCode:'409',error:'Duplicate',message:'The resource already exists'}};files.set(path,blob);return h?{data:null,error:lost}:{data:{path},error:null}},remove:async()=>{s.removed++}})},
  from:()=>{let row,want;const q={insert(r){row=r;return q},select:()=>q,eq(k,v){want=v;return q},single:async()=>{const h=hit('insert');if(h==='fail')return {data:null,error:lost};if(rows.has(row.id))return {data:null,error:{code:'23505',message:'duplicate key'}};rows.set(row.id,row);return h?{data:null,error:lost}:{data:{id:row.id},error:null}},
   maybeSingle:async()=>hit('select')?{data:null,error:lost}:{data:rows.has(want)?{id:want}:null,error:null}};return q}};return s}
for(const [name,set] of [['圖片索引已寫入但沒收到回應',s=>{s.lose='insert'}],['檔案已上傳但沒收到回應',s=>{s.lose='upload'}],['檔案沒上傳成功',s=>{s.fail='upload'}],['圖片索引沒寫入',s=>{s.fail='insert'}]])
 test(`圖片重試：${name}，再按一次仍只有一張`,async()=>{const s=storage(),c=createCatalogService(s.client);set(s);await assert.rejects(()=>c.addImage('p',{...shot(),key:'k'}));
  const r=await c.addImage('p',{...shot(2),key:'k'});assert.equal(s.rows.size,1);assert.equal(s.files.size,1);assert.equal(r.id,[...s.rows.keys()][0]);assert.deepEqual([...s.files.keys()],[[...s.rows.values()][0].storage_path]);assert.equal(s.removed,0)});
test('圖片重試：先查結果，查不到結果就停下來；不同商品、不同圖片、成功後再傳各算新的一次',async()=>{const s=storage(),c=createCatalogService(s.client);
 s.lose='insert';await assert.rejects(()=>c.addImage('p',{...shot(),key:'k'}));s.fail='select';await assert.rejects(()=>c.addImage('p',{...shot(),key:'k'}));assert.equal(s.files.size,1,'還不知道結果，不再上傳');
 await c.addImage('q',{...shot(),key:'k'});await c.addImage('p',{...shot(),key:'other'});assert.equal(s.rows.size,3);await c.addImage('p',{...shot(),key:'k'});assert.equal(s.rows.size,3);await c.addImage('p',{...shot(),key:'k'});assert.equal(s.rows.size,4);
 // 沒收到回應的那一次比查詢晚寫入：不會變兩張
 const t=storage(),d=createCatalogService(t.client);t.fail='insert';await assert.rejects(()=>d.addImage('p',{...shot(),key:'k'}));const from=t.client.from;let n=0;t.client.from=()=>{const q=from(),get=q.maybeSingle;q.maybeSingle=async()=>{const r=await get();if(!n++){const id=[...t.files.keys()][0].slice(2,38);t.rows.set(id,{id})}return r};return q};
 await d.addImage('p',{...shot(),key:'k'});assert.equal(t.rows.size,1)});
test('價格不是整數不能直接買；付款回報期限前 1 毫秒可回報，剛好截止就關閉',()=>{
 for(const price of [80.5,0.5,99.99])assert.equal(itemState({price,status:'available',stock_quantity:2},1),'inquiry');
 const T=Date.parse('2026-12-28T04:00:00Z'),iso=ms=>new Date(ms).toISOString(),o={id:'o',status:'awaiting_payment',payment_method:'bank',total:180,received:0,payment_reported:false,created_at:iso(T),hold_until:iso(T+36e5),report_until:iso(T+72e5)};
 assert.deepEqual([-1,0,1].map(d=>payPhase(o,T+72e5+d)),['report','closed','closed']);assert.deepEqual([-1,0,1].map(d=>payPhase(o,T+36e5+d)),['pay','report','report']);
 assert.deepEqual([-1,0,1].map(d=>orderAsShown(o,T+72e5+d).expired??false),[false,true,true])});
test('載入更多讀完後總數比列出的多：提示有新訂單',()=>{const d=(matched,next=null)=>({counts:{},matched,next});
 assert.equal(moreNote(d(402),401,{state:'all',query:''}),'已列出 401／402，有新的訂單，請重新整理');assert.equal(moreNote(d(401),401,{state:'all',query:''}),'');assert.equal(moreNote(d(400),401,{state:'all',query:''}),'')});
