// 在本機臨時的 PostgreSQL 上演練 product-names-en：預檢、套用、核對、重跑、現況不同、退回，以及和 product-official-names 先後都能跑。
// 只連自己開的臨時資料庫（unix socket），結束就刪。用法：node scripts/pg16-names-en-rehearsal.mjs（PGBIN 可指定程式目錄；root 會改用 postgres 身分）
import {spawnSync} from 'node:child_process';import {mkdtempSync,rmSync,chownSync,chmodSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const BIN=process.env.PGBIN||'/usr/lib/postgresql/16/bin',at=f=>new URL('../'+f,import.meta.url).pathname,read=f=>readFileSync(at('supabase/review/'+f+'.sql'),'utf8'),root=process.getuid?.()===0,E='product-names-en',O='product-official-names';
const plan=n=>new Map(JSON.parse(read(n).split('$j$')[1]).map(x=>[x.sku,x])),en=plan(E),off=plan(O),catalog=JSON.parse(readFileSync(at('tests/fixtures/catalog-snapshot.json'),'utf8')).products;
const dir=mkdtempSync(join(tmpdir(),'wj-pg-'));chmodSync(dir,0o755);if(root){const id=n=>Number(spawnSync('id',[n,'postgres'],{encoding:'utf8'}).stdout);chownSync(dir,id('-u'),id('-g'))}
const go=(c,a,input)=>{const cmd=[join(BIN,c),...a],[x,...y]=root?['runuser','-u','postgres','--',...cmd]:cmd,r=spawnSync(x,y,{input,encoding:'utf8',cwd:dir,maxBuffer:1<<28,env:{PATH:process.env.PATH,LC_ALL:'C.UTF-8',PGHOST:dir,PGUSER:'postgres'}});if(r.status)throw Error(c+'：'+(r.stderr||r.stdout).slice(0,600));return r.stdout};
const psql=s=>go('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-d','t'],s).trim(),file=(n,x='')=>psql(read(n+x)),fails=f=>{try{f();return ''}catch(e){return e.message}},q=s=>"'"+String(s).replace(/'/g,"''")+"'";
let bad=0,all=0;const ok=(name,x,more='')=>{all++;if(!x)bad++;console.log((x?'ok   ':'FAIL ')+name+(x?'':' '+more))},good=s=>!/\|f\|/.test(s),mark=s=>s.split('\n').filter(l=>l.startsWith('指紋')).join(),state=()=>psql('select * from products order by id');
try{
 go('initdb',['-D',join(dir,'data'),'-U','postgres','-A','trust','--locale=C.UTF-8','-E','UTF8']);go('pg_ctl',['-D',join(dir,'data'),'-w','-l',join(dir,'log'),'-o',`-k ${dir} -c listen_addresses='' -c fsync=off`,'start']);go('createdb',['t']);
 const base=read('staging-base'),table=n=>base.split('\n').find(l=>l.startsWith(`create table public.${n}(`));
 psql(['products','audit_logs','product_categories','category_assignments','product_images'].map(table).join('\n')+"insert into product_categories values(gen_random_uuid(),'色違',1);");
 psql(catalog.map((p,i)=>{const o=off.get(p.sku),r=o?{name:o.zh0,name_en:o.en0,description:o.d0,aliases:o.a0}:p;return `insert into products(id,sku,name_zh,name_en,description_public,aliases,public_price_twd,manual_sort_order) values(${q(p.id)},${q(p.sku)},${q(r.name)},${q(en.get(p.sku)?.en0??r.name_en)},${q(r.description)},array[${r.aliases.map(q)}]::text[],${100+i},${i*10});`}).join('\n'));
 const start=state(),pre=file(E,'-precheck');ok('預檢全部成立',good(pre),pre);ok('還沒套用時核對不會過',!good(file(E,'-verify')));
 psql("update products set name_en='X' where sku='WJ-0079'");const edited=state();ok('有一件現況不同：整批不改，並指出是哪一件',/整批不改：WJ-0079/.test(fails(()=>file(E)))&&state()===edited);psql(`update products set name_en=${q(en.get('WJ-0079').en0)} where sku='WJ-0079'`);
 file(E);const ver=file(E,'-verify'),done=state();ok('核對全部成立',good(ver),ver);ok('其他欄位和其他商品都沒變',mark(ver)===mark(pre)&&mark(ver).length>40);ok('稽核 4 筆',psql('select count(*) from audit_logs')==='4');
 file(E);ok('重跑不再改、不多寫稽核',state()===done&&psql('select count(*) from audit_logs')==='4');
 file(O);ok('先英文名、後官方名稱：兩份核對都成立',good(file(E,'-verify'))&&good(file(O,'-verify')));const both=state();
 file(E,'-rollback');ok('單獨退回英文名，官方名稱不受影響',good(file(E,'-precheck'))&&good(file(O,'-verify')));file(E);ok('先官方名稱、後英文名：結果相同',state()===both);
 file(O,'-rollback');file(E,'-rollback');file(E,'-rollback');ok('都退回後逐字相同',state()===start);
}catch(e){bad++;console.log('FAIL '+e.message)}
finally{try{go('pg_ctl',['-D',join(dir,'data'),'-m','immediate','stop'])}catch{}rmSync(dir,{recursive:true,force:true})}
console.log(`${all-bad}/${all} passed`);process.exitCode=bad?1:0;
