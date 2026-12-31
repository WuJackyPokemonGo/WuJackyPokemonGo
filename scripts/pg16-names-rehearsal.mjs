// 在本機臨時的 PostgreSQL 上演練 product-official-names：預檢、套用、核對、重跑、有人同時改商品、退回。
// 只連自己開的臨時資料庫（unix socket，不開網路埠），結束就刪。用法：node scripts/pg16-names-rehearsal.mjs（PGBIN 可指定 PostgreSQL 程式目錄；用 root 執行時會改用 postgres 身分）
import {spawn,spawnSync} from 'node:child_process';import {mkdtempSync,rmSync,chownSync,chmodSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const BIN=process.env.PGBIN||'/usr/lib/postgresql/16/bin',at=f=>new URL('../'+f,import.meta.url).pathname,R=at('supabase/review/'),N='product-official-names',root=process.getuid?.()===0;
const read=f=>readFileSync(R+f+'.sql','utf8'),plan=JSON.parse(read(N).split('$j$')[1]),M=new Map(plan.map(x=>[x.sku,x])),catalog=JSON.parse(readFileSync(at('tests/fixtures/catalog-snapshot.json'),'utf8')).products;
const dir=mkdtempSync(join(tmpdir(),'wj-pg-'));chmodSync(dir,0o755);if(root){const id=n=>Number(spawnSync('id',[n,'postgres'],{encoding:'utf8'}).stdout);chownSync(dir,id('-u'),id('-g'))}
const wrap=(c,a)=>root?['runuser',['-u','postgres','--',c,...a]]:[c,a],env={PATH:process.env.PATH,LC_ALL:'C.UTF-8',PGHOST:dir,PGUSER:'postgres'},OPT=['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-d'];
const go=(c,a,input)=>{const [x,y]=wrap(join(BIN,c),a),r=spawnSync(x,y,{input,encoding:'utf8',env,cwd:dir,maxBuffer:1<<28});if(r.status)throw Error(c+'：'+(r.stderr||r.stdout).slice(0,600));return r.stdout};
const psql=s=>go('psql',[...OPT,'t'],s).trim(),file=(x='')=>psql(read(N+x)),fails=f=>{try{f();return ''}catch(e){return e.message}},q=s=>"'"+String(s).replace(/'/g,"''")+"'";
let bad=0,all=0;const ok=(name,x,more='')=>{all++;if(!x)bad++;console.log((x?'ok   ':'FAIL ')+name+(x?'':' '+more))},good=s=>!/\|f\|/.test(s),mark=s=>s.split('\n').filter(l=>l.startsWith('指紋')).join();
const STATE='select * from products order by id;select product_id,category_id from category_assignments order by 1,2;select * from product_images order by id;';
try{
 go('initdb',['-D',join(dir,'data'),'-U','postgres','-A','trust','--locale=C.UTF-8','-E','UTF8']);go('pg_ctl',['-D',join(dir,'data'),'-w','-l',join(dir,'log'),'-o',`-k ${dir} -c listen_addresses='' -c fsync=off`,'start']);
 console.log(go('psql',[...OPT,'postgres'],'select version()').trim());go('createdb',['t']);
 const base=readFileSync(R+'staging-base.sql','utf8'),table=n=>base.split('\n').find(l=>l.startsWith(`create table public.${n}(`));
 psql(['products','audit_logs','product_categories','category_assignments','product_images'].map(table).join('\n')+"insert into product_categories values(gen_random_uuid(),'色違',1),(gen_random_uuid(),'背景',2);");
 psql(catalog.map((p,i)=>{const t=M.get(p.sku),r=t?{name:t.zh0,name_en:t.en0,description:t.d0,aliases:t.a0}:p,tags=t?.shiny?['背景']:p.tags;
  return `insert into products(id,sku,name_zh,name_en,description_public,aliases,public_price_twd,manual_sort_order) values(${q(p.id)},${q(p.sku)},${q(r.name)},${q(r.name_en)},${q(r.description)},array[${r.aliases.map(q)}]::text[],${100+i},${i*10});insert into category_assignments select ${q(p.id)},id from product_categories where name in(${tags.map(q)});insert into product_images(id,product_id,public_path) values(gen_random_uuid(),${q(p.id)},'x');`}).join('\n'));
 const start=psql(STATE),pre=file('-precheck');ok('預檢全部成立',good(pre),pre);ok('還沒套用時核對不會過',!good(file('-verify')));
 psql("update products set aliases=array_append(aliases,'店主新增') where sku='WJ-0318'");const edited=psql(STATE);ok('有一件現況不同：整批不改，並指出是哪一件',/整批不改：WJ-0318/.test(fails(()=>file()))&&psql(STATE)===edited);psql("update products set aliases=aliases[1:cardinality(aliases)-1] where sku='WJ-0318'");
 // 後台正好在存同一件商品：等 5 秒就放棄，什麼都沒改。
 {const [x,y]=wrap(join(BIN,'psql'),['-X','-q','-A','-t','-d','t']),p=spawn(x,y,{env,cwd:dir,stdio:['pipe','pipe','inherit']});p.stdin.write("begin;update products set public_price_twd=public_price_twd where sku='WJ-0278';\n\\echo READY\n");await new Promise(r=>p.stdout.on('data',d=>String(d).includes('READY')&&r()));
  const t=Date.now(),e=fails(()=>file());ok('有人正在存同一件商品：5 秒內放棄',/lock timeout/.test(e)&&Date.now()-t<8000,e);p.stdin.end('rollback;\n');await new Promise(r=>p.on('close',r));ok('放棄後資料不變',psql(STATE)===start)}
 file();const ver=file('-verify'),done=psql(STATE);ok('核對全部成立',good(ver),ver);ok('不在清單的文字、所有 SKU／價格／排序／圖片都沒變',mark(ver)===mark(pre)&&mark(ver).length>40);
 ok('稽核 84 筆，記下改前改後',psql("select count(*)||','||count(*) filter(where before_data->>'name_zh' is not null and before_data<>after_data) from audit_logs")==='84,84');
 file();ok('重跑不再改、不多寫稽核',psql(STATE)===done&&psql('select count(*) from audit_logs')==='84');
 file('-rollback');ok('退回後逐字相同',psql(STATE)===start);file('-rollback');ok('退回重跑也相同',psql(STATE)===start);ok('退回後預檢成立',good(file('-precheck')));file();ok('退回後可以再套用',psql(STATE)===done);
}catch(e){bad++;console.log('FAIL '+e.message)}
finally{try{go('pg_ctl',['-D',join(dir,'data'),'-m','immediate','stop'])}catch{}rmSync(dir,{recursive:true,force:true})}
console.log(`${all-bad}/${all} passed`);process.exitCode=bad?1:0;
