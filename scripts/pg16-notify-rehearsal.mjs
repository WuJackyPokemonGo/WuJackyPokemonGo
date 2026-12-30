// 在本機臨時的 PostgreSQL 上演練 notification-reliability：兩個程式真的同時領取、租約逾時、連續中斷、夜間交界、套用和退回。
// 只連自己開的臨時資料庫（unix socket，不開網路埠），結束就刪。用法：node scripts/pg16-notify-rehearsal.mjs（PGBIN 可指定 PostgreSQL 程式目錄；用 root 執行時會改用 postgres 身分）
import {spawn,spawnSync} from 'node:child_process';import {mkdtempSync,rmSync,chownSync,chmodSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {prodLike} from '../tests/prod-like-db.mjs';
const BIN=process.env.PGBIN||'/usr/lib/postgresql/16/bin',R=new URL('../supabase/review/',import.meta.url).pathname,N='notification-reliability',WAIT='order-wait-reminders',TOKEN='f'.repeat(64),root=process.getuid?.()===0;
const dir=mkdtempSync(join(tmpdir(),'wj-pg-'));chmodSync(dir,0o755);if(root){const id=n=>Number(spawnSync('id',[n,'postgres'],{encoding:'utf8'}).stdout);chownSync(dir,id('-u'),id('-g'))}
const wrap=(c,a)=>root?['runuser',['-u','postgres','--',c,...a]]:[c,a],env={PATH:process.env.PATH,LC_ALL:'C.UTF-8',PGHOST:dir,PGUSER:'postgres'},OPT=['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-d'];
const go=(c,a,input)=>{const [x,y]=wrap(join(BIN,c),a),r=spawnSync(x,y,{input,encoding:'utf8',env,cwd:dir,maxBuffer:1<<28});if(r.status)throw Error(c+'：'+(r.stderr||r.stdout).slice(0,600));return r.stdout};
const psql=(db,sql)=>go('psql',[...OPT,db],sql).trim(),file=(db,f)=>psql(db,readFileSync(R+f+'.sql','utf8'));
// 獨立連線，一句一句送，用來排出真正的交錯順序。
const session=db=>{const [x,y]=wrap(join(BIN,'psql'),['-X','-q','-A','-t','-d',db]),p=spawn(x,y,{env,cwd:dir,stdio:['pipe','pipe','inherit']});let buf='',wake=()=>{};p.stdout.on('data',d=>{buf+=d;wake()});let n=0;
 return {send:async sql=>{const mark='~'+(++n)+'~';p.stdin.write(sql+';\n\\echo '+mark+'\n');while(!buf.includes(mark))await new Promise(r=>wake=r);const i=buf.indexOf(mark),out=buf.slice(0,i).trim();buf=buf.slice(i+mark.length+1);return out},end:()=>new Promise(r=>{p.on('close',r);p.stdin.end()})}};
const work=(a,p={})=>`select private.maintenance_work('${TOKEN}','${a}','${JSON.stringify(p)}')`,notes=s=>JSON.parse(s).notifications,CLAIM=work('claim',{leases:true});
const STATE=`select 'f',p.oid::regprocedure,pg_get_functiondef(p.oid),p.proacl,pg_get_userbyid(p.proowner) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind='f' order by p.oid::regprocedure::text;
 select 't',tgrelid::regclass,pg_get_triggerdef(oid),tgenabled from pg_trigger where not tgisinternal order by tgrelid::regclass::text,tgname;
 select 'c',a.attrelid::regclass,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace s on s.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where s.nspname in('public','private') and c.relkind in('r','v') and a.attnum>0 and not a.attisdropped order by a.attrelid::regclass::text,a.attnum;
 select 'r',c.oid::regclass,c.relacl,c.relrowsecurity from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname in('public','private') and c.relkind in('r','v','S') order by c.oid::regclass::text;
 select 'k',conrelid::regclass,conname,pg_get_constraintdef(oid) from pg_constraint order by conrelid::regclass::text,conname;select 'i',indexname,indexdef from pg_indexes where schemaname in('public','private') order by 2;
 select 'j',jobname,schedule,command,active from cron.job order by 2;select 's',md5(string_agg(key||value::text,',' order by key)) from public.app_settings;select 'b',count(*) from private.backup_runs;`;
let bad=0,all=0;const ok=(name,x,more='')=>{all++;if(!x)bad++;console.log((x?'ok   ':'FAIL ')+name+(x?'':' '+more))},uniq=a=>new Set(a).size===a.length;
try{
 go('initdb',['-D',join(dir,'data'),'-U','postgres','-A','trust','--locale=C.UTF-8','-E','UTF8']);go('pg_ctl',['-D',join(dir,'data'),'-w','-l',join(dir,'log'),'-o',`-k ${dir} -c listen_addresses='' -c fsync=off`,'start']);
 console.log(psql('postgres','select version()'));go('createdb',['base']);
 psql('base',(await prodLike()).map(([n,s])=>(n==='Supabase 替身'?'set allow_system_table_mods=on;\n':'')+s+'\n').join(''));file('base',WAIT);
 psql('base',`update app_settings set value=value||'{"discord_enabled":true,"backup_enabled":false,"report_hour":23}' where key='jobs';select vault.create_secret('https://discord.com/api/webhooks/1/test','wj_discord_webhook');update vault.secrets set secret='${TOKEN}' where name='wj_maintenance_token'`);
 const copy=(n,from='base')=>(go('createdb',['-T',from,n]),n),fill=(db,n)=>psql(db,`insert into private.notification_outbox(dedupe_key,payload) select 'n'||i,jsonb_build_object('type','checkout_order','code','n'||i) from generate_series(1,${n}) i`);
 {const pre=file('base',N+'-precheck'),before=psql('base',STATE),db=copy('apply');ok('預檢全部成立',!/\|f\|/.test(pre),pre);file(db,N);const on=psql(db,STATE),ver=file(db,N+'-verify'),mark=s=>s.split('\n').filter(l=>l.startsWith('指紋')).join();ok('核對全部成立',!/\|f\|/.test(ver),ver);ok('其他函式和排程指紋相同',mark(pre)&&mark(pre)===mark(ver));file(db,N);ok('重跑不變',psql(db,STATE)===on);
  file(db,N+'-rollback');ok('退回後整個結構逐字相同',psql(db,STATE)===before);file(db,N+'-rollback');ok('退回重跑也相同',psql(db,STATE)===before)}
 copy('new');file('new',N);
 {const db=copy('two','new');fill(db,25);const a=session(db),b=session(db);
  // 甲的交易還沒結束時乙就來領；直接呼叫領取函式，避開每日工作的排隊鎖，才會真的同時。
  await a.send('begin');const x=JSON.parse(await a.send('select private.notification_claim(true)')),t=Date.now(),y=JSON.parse(await b.send('select private.notification_claim(true)'));ok('甲還沒結束，乙不用等就領到別的',Date.now()-t<2000&&y.length===10);await a.send('commit');
  ok('兩個程式同時領取：20 則都不重複，租約編號不同',uniq([...x,...y].map(n=>n.id))&&x.length===10&&x[0].lease!==y[0].lease);
  const [p,q]=await Promise.all([a.send(CLAIM),b.send(CLAIM)]);ok('經過正式入口同時領取：剩下 5 則只有一邊領到',notes(p).length+notes(q).length===5);
  // 乙還在送的時候，甲用自己的租約回報乙的那一則。
  await a.send(work('notification_result',{id:y[0].id,lease:x[0].lease,status:'http_500'}));ok('拿別人的租約回報不算',psql(db,`select attempts||','||(lease_until is not null) from private.notification_outbox where id=${y[0].id}`)==='0,true');
  // 兩邊同時回報同一則：先送達、後失敗，失敗要等前一筆結束，然後不算。
  await b.send('begin');await b.send(work('notification_result',{id:y[0].id,lease:y[0].lease,status:'delivered'}));const late=a.send(work('notification_result',{id:y[0].id,lease:y[0].lease,status:'http_500'}));await new Promise(r=>setTimeout(r,200));await b.send('commit');ok('同時回報：已送達不會被改回失敗',/"saved": false/.test(await late)&&psql(db,`select last_status from private.notification_outbox where id=${y[0].id}`)==='delivered');await a.end();await b.end()}
 {const db=copy('lease','new');fill(db,1);const a=session(db),b=session(db),[x]=notes(await a.send(CLAIM));ok('租約沒到期，別人領不到',notes(await b.send(CLAIM)).length===0);
  await b.send(`update private.notification_outbox set lease_until=clock_timestamp()+interval '1 second'`);await new Promise(r=>setTimeout(r,1300));ok('到期的這一輪先延後',notes(await b.send(CLAIM)).length===0);await b.send("update private.notification_outbox set next_attempt_at=now()");const [y]=notes(await b.send(CLAIM));ok('之後重新領取：新租約、標可能重複',y&&y.lease!==x.lease&&y.maybe_sent);
  await a.send(work('notification_result',{id:x.id,lease:x.lease,status:'http_500'}));await b.send(work('notification_result',{id:y.id,lease:y.lease,status:'delivered'}));await a.send(work('notification_result',{id:x.id,lease:x.lease,status:'http_500'}));ok('逾時的舊程式前後都回報失敗，結果仍是已送達',psql(db,'select last_status from private.notification_outbox')==='delivered');await a.end();await b.end()}
 {const db=copy('crash','new');fill(db,35);const seen=new Set();let rounds=0;
  // 每一輪領走就當掉，過 15 分鐘再來。
  for(;rounds<40;rounds++){const got=notes(psql(db,CLAIM));got.forEach(n=>seen.add(n.id));psql(db,"update private.notification_outbox set lease_until=lease_until-interval '15 minutes',next_attempt_at=next_attempt_at-interval '15 minutes'");if(rounds===3)ok('連續中斷：四輪內 35 則都輪到過，不會卡在前 10 則',seen.size===35,String(seen.size));if(!got.length&&rounds>3&&psql(db,'select count(*) from private.notification_outbox where attempts<3')==='0')break}
  ok('連續中斷：每則滿三次就停，不會無限重送',rounds<40&&psql(db,'select min(attempts)||\',\'||max(attempts)||\',\'||count(*) filter(where last_status=\'unconfirmed\') from private.notification_outbox')==='3,3,35')}
 {const db=copy('night','new');psql(db,`with o as(insert into orders(status,public_subtotal_twd,public_code) values('pending_review',80,'WJ-N') returning id),s as(insert into app_settings(key,value) select 'checkout_order:'||id,jsonb_build_object('active',true,'payment_report','{}'::jsonb,'reported_at','2026-12-30T00:00:00Z') from o) insert into private.notification_outbox(dedupe_key,payload,next_attempt_at) select 'checkout_report_waiting:'||id||':20261230','{"type":"checkout_report_waiting","code":"WJ-N"}','2026-12-30T00:00:00Z' from o;delete from private.notification_outbox where payload->>'type'='new_order'`);
  const at=t=>JSON.parse(psql(db,`select private.notification_claim(true,'${t}+08')`)).length,next=()=>psql(db,"select to_char(next_attempt_at at time zone 'Asia/Taipei','MM-DD HH24:MI')||','||attempts from private.notification_outbox"),undo=()=>psql(db,"update private.notification_outbox set lease_until=null,next_attempt_at='2026-12-30T00:00:00Z'");
  ok('21:59:59 照送',at('2026-12-30 21:59:59')===1);undo();for(const t of ['2026-12-30 22:00:00','2026-12-31 00:00:00','2026-12-31 09:59:59']){ok(t+' 延到 10:00，不算次數',at(t)===0&&next()==='12-31 10:00,0',next());undo()}
  ok('跨年夜延到元旦 10:00',at('2026-12-31 23:30:00')===0&&next()==='01-01 10:00,0',next());ok('10:00 整重驗後送出',at('2027-01-01 10:00:00')===1)}
 {const db=copy('locked','base'),a=session(db);await a.send('begin');await a.send('lock table private.notification_outbox in access exclusive mode');let e='';const t=Date.now();try{file(db,N)}catch(x){e=x.message}ok('通知佇列被鎖住時：5 秒內放棄，什麼都沒改',/lock timeout/.test(e)&&Date.now()-t<9000,e);await a.send('rollback');await a.end();ok('放棄後可以再套',(file(db,N),!/\|f\|/.test(file(db,N+'-verify'))))}
}catch(e){bad++;console.log('FAIL '+e.message)}
finally{try{go('pg_ctl',['-D',join(dir,'data'),'-m','immediate','stop'])}catch{}rmSync(dir,{recursive:true,force:true})}
console.log(`${all-bad}/${all} passed`);process.exitCode=bad?1:0;
