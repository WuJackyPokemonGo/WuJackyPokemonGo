// 在本機臨時的 PostgreSQL 上演練第二波 SQL：照順序套、反向退、等候提醒單獨套和退，逐字比對整個 public／private 結構。
// 只連自己開的臨時資料庫（unix socket，不開網路埠），結束就刪。用法：node scripts/pg16-wave2-rehearsal.mjs（PGBIN 可指定 PostgreSQL 程式目錄；用 root 執行時會改用 postgres 身分）
import {spawn,spawnSync} from 'node:child_process';import {mkdtempSync,rmSync,chownSync,chmodSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {prodLike,WAVE2} from '../tests/prod-like-db.mjs';
const BIN=process.env.PGBIN||'/usr/lib/postgresql/16/bin',R=new URL('../supabase/review/',import.meta.url).pathname,WAIT='order-wait-reminders',root=process.getuid?.()===0;
const dir=mkdtempSync(join(tmpdir(),'wj-pg-'));chmodSync(dir,0o755);if(root){const id=n=>Number(spawnSync('id',[n,'postgres'],{encoding:'utf8'}).stdout);chownSync(dir,id('-u'),id('-g'))}
const wrap=(c,a)=>root?['runuser',['-u','postgres','--',c,...a]]:[c,a],env={PATH:process.env.PATH,LC_ALL:'C.UTF-8',PGHOST:dir,PGUSER:'postgres'};
const go=(c,a,input)=>{const [x,y]=wrap(join(BIN,c),a),r=spawnSync(x,y,{input,encoding:'utf8',env,cwd:dir,maxBuffer:1<<28});if(r.status)throw Error(c+'：'+(r.stderr||r.stdout).slice(0,600));return r.stdout};
const psql=(db,sql)=>go('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-d',db],sql),file=(db,f)=>go('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-d',db],spawnSync('cat',[R+f+'.sql'],{encoding:'utf8'}).stdout);
const STATE=`select 'f',p.oid::regprocedure,pg_get_functiondef(p.oid),p.proacl,pg_get_userbyid(p.proowner) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind='f' order by p.oid::regprocedure::text;
 select 't',tgrelid::regclass,pg_get_triggerdef(oid),tgenabled from pg_trigger where not tgisinternal order by tgrelid::regclass::text,tgname;
 select 'c',a.attrelid::regclass,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace s on s.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where s.nspname in('public','private') and c.relkind in('r','v') and a.attnum>0 and not a.attisdropped order by a.attrelid::regclass::text,a.attnum;
 select 'r',c.oid::regclass,c.relacl,c.relrowsecurity from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname in('public','private') and c.relkind in('r','v','S') order by c.oid::regclass::text;
 select 'k',conrelid::regclass,conname,pg_get_constraintdef(oid) from pg_constraint order by conrelid::regclass::text,conname;select 'i',schemaname,indexname,indexdef from pg_indexes where schemaname in('public','private') order by 2,3;
 select 'p',schemaname,tablename,policyname,cmd,qual,with_check from pg_policies order by 2,3,4;select 'j',jobname,schedule,command,active from cron.job order by 2;
 select 's',md5(string_agg(key||value::text,',' order by key)) from public.app_settings;select 'o',md5(coalesce(string_agg(o::text,',' order by id),'')) from public.orders o;`;
const state=db=>psql(db,STATE);let bad=0,all=0;const ok=(name,x,more='')=>{all++;if(!x)bad++;console.log((x?'ok   ':'FAIL ')+name+(x?'':' '+more))};
const diff=(a,b)=>{const x=new Set(a.split('\n')),y=new Set(b.split('\n'));return [...a.split('\n').filter(l=>!y.has(l)).map(l=>'- '+l),...b.split('\n').filter(l=>!x.has(l)).map(l=>'+ '+l)].slice(0,6).join('\n').slice(0,900)};
try{
 go('initdb',['-D',join(dir,'data'),'-U','postgres','-A','trust','--locale=C.UTF-8','-E','UTF8']);go('pg_ctl',['-D',join(dir,'data'),'-w','-l',join(dir,'log'),'-o',`-k ${dir} -c listen_addresses='' -c fsync=off`,'start']);
 console.log(psql('postgres','select version()').trim());go('createdb',['base']);
 psql('base',(await prodLike()).map(([n,s])=>`\\echo '-- ${n}'\n`+(n==='Supabase 替身'?'set allow_system_table_mods=on;\n':'')+s+'\n').join(''));
 psql('base',"insert into orders(status,public_subtotal_twd,public_code) values('arrived_for_check',80,'WJ-1226-AB2C');insert into app_settings(key,value) select 'checkout_order:'||id::text,'{\"active\":true}' from orders");
 const copy=n=>(go('createdb',['-T','base',n]),n),base=state('base');
 {const db=copy('seq'),before=[];for(const f of WAVE2){before.push(state(db));file(db,f);const now=state(db);file(db,f);ok('重跑不變 '+f,state(db)===now,diff(now,state(db)))}
  const full=state(db);for(let i=WAVE2.length-1;i>=0;i--){file(db,WAVE2[i]+'-rollback');const keep=s=>i?s:s.split('\n').filter(l=>!l.includes('checkout_failures')).join('\n');ok('退回後逐字相同 '+WAVE2[i],keep(state(db))===before[i],diff(before[i],keep(state(db))))}
  const first=copy('first');file(first,WAIT);for(const f of WAVE2)if(f!==WAIT)file(first,f);ok('等候提醒先上、其他七支後上，結果和照順序套相同',state(first)===full,diff(full,state(first)))}
 {const db=copy('alone'),pre=file(db,WAIT+'-precheck');ok('預檢不改東西',state(db)===base);file(db,WAIT);const added=diff(base,state(db));
  ok('單獨套用沒有動到任何既有的行',!added.split('\n').some(l=>l.startsWith('- ')),added);const mark=s=>s.split('\n').filter(l=>l.startsWith('指紋')).join();ok('核對全部 true（除了指紋和參考）',!/\|f\|/.test(file(db,WAIT+'-verify')));ok('套用前後指紋相同',mark(pre)&&mark(pre)===mark(file(db,WAIT+'-verify')));
  file(db,WAIT+'-rollback');ok('單獨退回後逐字相同',state(db)===base,diff(base,state(db)));file(db,WAIT+'-rollback');ok('退回重跑也相同',state(db)===base);ok('退回後指紋相同',mark(file(db,WAIT+'-precheck'))===mark(pre))}
 {const db=copy('locked'),[x,y]=wrap(join(BIN,'psql'),['-X','-q','-d',db]),p=spawn(x,y,{env,cwd:dir,stdio:['pipe','pipe','ignore']});p.stdin.write('begin;lock table public.orders,public.app_settings,private.notification_outbox in access exclusive mode;\n\\echo ready\n');await new Promise(r=>p.stdout.once('data',r));
  const t=Date.now();let e='';try{file(db,WAIT)}catch(x){e=x.message}ok('訂單、設定、通知佇列都被鎖住時照樣能套用（套用不碰這三張表）',!e&&Date.now()-t<4000,e);p.stdin.end('rollback;\n');await new Promise(r=>p.on('close',r))}
}catch(e){bad++;console.log('FAIL '+e.message)}
finally{try{go('pg_ctl',['-D',join(dir,'data'),'-m','immediate','stop'])}catch{}rmSync(dir,{recursive:true,force:true})}
console.log(`${all-bad}/${all} passed`);process.exitCode=bad?1:0;
