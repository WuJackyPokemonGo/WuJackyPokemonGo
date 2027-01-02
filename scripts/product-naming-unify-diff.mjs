// 對照九種語言的商品畫面名稱：改前（目錄快照）與改後（套用命名計畫之後）。
// 不連資料庫。用法：node scripts/product-naming-unify-diff.mjs
import {readFileSync} from 'node:fs';
import {localProductName} from '../product-local-names.mjs';
import {withPremierBall,withCostumeName} from '../product-display-name.mjs';

const read=f=>JSON.parse(readFileSync(new URL('../'+f,import.meta.url),'utf8'));
const catalog=read('data/catalog-snapshot.json').products;
const plan=read('supabase/review/product-naming-unify-20270102.json');
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
const rename=new Map(plan.rename.map(r=>[r.sku,r]));
const aliasAdd=new Map(plan.alias_add.map(r=>[r.sku,r.add]));
const hold=new Set([...(plan.not_approved||[]),...(plan.skipped||[])]);

const display=(p,lang)=>{
 if(lang==='zh')return p.name;
 const en=(p.name_en||'').trim()||p.name;
 if(lang==='ja'||lang==='ko')return localProductName(en,lang)||withCostumeName(withPremierBall(en,lang),lang);
 return withCostumeName(withPremierBall(en,lang),lang);
};
const afterProduct=p=>{
 const r=rename.get(p.sku);
 const add=aliasAdd.get(p.sku)||[];
 const aliases=[...(p.aliases||[])];
 for(const tok of add)if(!aliases.includes(tok))aliases.push(tok);
 return r?{...p,name:r.zh1,name_en:r.en1,aliases}:{...p,aliases};
};

const before=catalog.map(p=>({...p}));
const after=catalog.map(afterProduct);
const bySku=list=>new Map(list.map(p=>[p.sku,p]));
const B=bySku(before),A=bySku(after);

const counts=Object.fromEntries(LANGS.map(l=>[l,{changed:0,unchanged:0}]));
const failed=[];
const skipped=[];
const lines=[];

for(const p of before){
 const q=A.get(p.sku);
 const r=rename.get(p.sku);
 if(r&&(p.name!==r.zh0||p.name_en!==r.en0))skipped.push({sku:p.sku,reason:'snapshot names differ from approved old names',zh:p.name,en:p.name_en});
 if(hold.has(p.sku)&&(q.name!==p.name||q.name_en!==p.name_en))failed.push({sku:p.sku,reason:'unapproved SKU name changed'});
 for(const lang of LANGS){
  const b=display(p,lang),a=display(q,lang);
  if(a!==b)counts[lang].changed++;else counts[lang].unchanged++;
 }
 if(!r)continue;
 for(const lang of LANGS){
  const b=display(p,lang),a=display(q,lang);
  const expectZh=lang==='zh'?r.zh1:null;
  const expectEn=lang!=='zh'&&lang!=='ja'&&lang!=='ko'?display({name:r.zh1,name_en:r.en1},lang):null;
  if(expectZh&&a!==expectZh)failed.push({sku:p.sku,lang,reason:'zh name not updated',before:b,after:a,expected:expectZh});
  if(expectEn&&a!==expectEn)failed.push({sku:p.sku,lang,reason:'en-based name not updated',before:b,after:a,expected:expectEn});
  if((lang==='ja'||lang==='ko')){
   const oldLocal=localProductName(r.en0,lang),newLocal=localProductName(r.en1,lang);
   if(oldLocal&&!newLocal)failed.push({sku:p.sku,lang,reason:'local translation lost after rename',before:b,after:a,oldLocal});
   if(/\bShiny\b|色違い|색이 다른/.test(a))failed.push({sku:p.sku,lang,reason:'shiny still in display name',after:a});
  }
  if(lang==='en'&&/^Shiny\b/.test(a))failed.push({sku:p.sku,lang,reason:'English name still starts with Shiny',after:a});
 }
}

for(const [sku,add] of aliasAdd){
 const p=B.get(sku),q=A.get(sku);
 if(!p){failed.push({sku,reason:'alias SKU missing from snapshot'});continue}
 for(const tok of p.aliases||[])if(!(q.aliases||[]).includes(tok))failed.push({sku,reason:'existing alias removed',tok});
 for(const tok of add)if(!(q.aliases||[]).includes(tok))failed.push({sku,reason:'alias token not appended',tok});
}

console.log('catalog',catalog.length,'rename',plan.rename.length,'alias',plan.alias_add.length);
console.log('counts per language (changed / unchanged) across all catalog products:');
for(const lang of LANGS)console.log(`  ${lang}: ${counts[lang].changed} changed, ${counts[lang].unchanged} unchanged`);
console.log('approved rename display changes:');
for(const r of plan.rename){
 const p=B.get(r.sku),q=A.get(r.sku);
 lines.push(r.sku);
 for(const lang of LANGS){
  const b=display(p,lang),a=display(q,lang);
  lines.push(`  ${lang}: ${b} => ${a}`);
 }
}
console.log(lines.join('\n'));
console.log('skipped because snapshot names differ:',skipped.length?JSON.stringify(skipped,null,2):'none');
console.log('translation or update failures:',failed.length?JSON.stringify(failed,null,2):'none');
if(failed.length||skipped.length)process.exitCode=1;
