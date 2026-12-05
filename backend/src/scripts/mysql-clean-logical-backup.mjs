// Logical export of ONLY dich_vu_sua_chua on authenticated recovery copy 3309.
// Never imports application/.env, never connects to main or test databases, never writes source SQL.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const base='D:/DATN/.cache';
const recovery=base+'/mysql-recovery-clone/1796365849271_60d5cab005';
const cold=base+'/mysql-main-cold-backup/1796365453193_ce2befa5d0';
const run=base+'/mysql-clean-recovery/export-'+Date.now()+'_'+randomBytes(5).toString('hex');
const name='dich_vu_sua_chua';
const mariadb=createRequire('D:/DATN/backend/package.json')('mariadb');
const check=(v,c)=>{if(!v)throw Error(c)};
const quote=s=>{check(/^[A-Za-z0-9_]+$/.test(s),'UNSAFE_IDENTIFIER');return '`'+s+'`'};
const sha=s=>createHash('sha256').update(s).digest('hex');
const json=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?String(x):x,2);
const report={success:false,stage:'INPUT',sourcePort:3309,sourceDatabase:name,main3306Connected:false,
  otherInstancesConnected:false,sourceSqlWritten:false,mainWritten:false,originalBackupWritten:false,
  migrationsRun:false,seedRun:false,systemTablesExported:false,envFilesRead:false,restoreVerified:false};
let input,db;
async function hashFile(p){const h=createHash('sha256');for await(const b of fs.createReadStream(p))h.update(b);return h.digest('hex')}
async function identity(){const [r]=await db.query('SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir,VERSION() AS version,@@read_only AS readonly,@@event_scheduler AS scheduler');
  check(r.db===name&&Number(r.port)===3309&&r.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()===(recovery+'/data').toLowerCase()
    &&r.version.startsWith('10.4.32-MariaDB')&&Number(r.readonly)===1&&r.scheduler==='OFF','SOURCE_IDENTITY_REJECTED');}
async function idle(){const [r]=await db.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()',[name]);check(Number(r.n)===0,'SOURCE_DATABASE_HAS_OTHER_CLIENTS');}
async function inventory(){
  const [schema]=await db.query('SELECT DEFAULT_CHARACTER_SET_NAME AS charset,DEFAULT_COLLATION_NAME AS collation FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?',[name]);
  const tables=await db.query('SELECT TABLE_NAME AS name,TABLE_TYPE AS type,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME',[name]);
  check(tables.every(t=>['BASE TABLE','VIEW'].includes(t.type)),'UNSUPPORTED_DATABASE_OBJECT_TYPE');
  const output={schema,tables:{},objects:{views:{},routines:{},triggers:{},events:{}}};
  for(const t of tables){report.currentObject=t.name;
    if(t.type==='VIEW'){const [r]=await db.query(`SHOW CREATE VIEW ${quote(name)}.${quote(t.name)}`);check(typeof r['Create View']==='string','VIEW_DEFINITION_UNREADABLE');output.objects.views[t.name]={definitionSha256:sha(r['Create View'])};continue;}
    check(t.engine==='InnoDB','NON_INNODB_TABLE_REQUIRES_REVIEW');
    const [count]=await db.query(`SELECT COUNT(*) AS n FROM ${quote(name)}.${quote(t.name)}`);
    const [sum]=await db.query(`CHECKSUM TABLE ${quote(name)}.${quote(t.name)} EXTENDED`);
    const [ddl]=await db.query(`SHOW CREATE TABLE ${quote(name)}.${quote(t.name)}`);
    check(sum.Checksum!==null&&sum.Checksum!==undefined,'TABLE_CHECKSUM_UNAVAILABLE');
    output.tables[t.name]={engine:t.engine,rows:String(count.n),checksum:String(sum.Checksum),structureSha256:sha(ddl['Create Table'])};
  }
  const routines=await db.query('SELECT ROUTINE_NAME AS name,ROUTINE_TYPE AS type FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=? ORDER BY ROUTINE_TYPE,ROUTINE_NAME',[name]);
  for(const r of routines){check(['PROCEDURE','FUNCTION'].includes(r.type),'UNKNOWN_ROUTINE_TYPE');report.currentObject=r.name;
    const [ddl]=await db.query(`SHOW CREATE ${r.type} ${quote(name)}.${quote(r.name)}`);const definition=ddl[r.type==='PROCEDURE'?'Create Procedure':'Create Function'];
    check(typeof definition==='string','ROUTINE_DEFINITION_UNREADABLE');output.objects.routines[r.type+':'+r.name]={definitionSha256:sha(definition),sqlMode:ddl.sql_mode};}
  for(const [group,table,field,kind,key] of [['triggers','TRIGGERS','TRIGGER_SCHEMA','TRIGGER','SQL Original Statement'],['events','EVENTS','EVENT_SCHEMA','EVENT','Create Event']]){
    const list=await db.query(`SELECT ${kind}_NAME AS name FROM information_schema.${table} WHERE ${field}=? ORDER BY ${kind}_NAME`,[name]);
    for(const o of list){report.currentObject=o.name;const [ddl]=await db.query(`SHOW CREATE ${kind} ${quote(name)}.${quote(o.name)}`);check(typeof ddl[key]==='string','OBJECT_DEFINITION_UNREADABLE');output.objects[group][o.name]={definitionSha256:sha(ddl[key]),sqlMode:ddl.sql_mode};}
  }
  const [indexes]=await db.query('SELECT COUNT(*) AS n FROM (SELECT TABLE_NAME,INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? GROUP BY TABLE_NAME,INDEX_NAME) AS idx',[name]);
  const [foreignKeys]=await db.query('SELECT COUNT(*) AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?',[name]);
  output.indexCount=String(indexes.n);output.foreignKeyCount=String(foreignKeys.n);
  delete report.currentObject;return output;
}
try{
  const chunks=[];let size=0;for await(const b of process.stdin){const p=Buffer.from(b);size+=p.length;check(size<=8192,'INPUT_TOO_LARGE');chunks.push(p)}const bytes=Buffer.concat(chunks);
  try{input=JSON.parse(bytes.toString('utf8'))}finally{bytes.fill(0);chunks.forEach(b=>b.fill(0))}
  check(typeof input.user==='string'&&/^[A-Za-z0-9_]+$/.test(input.user)&&typeof input.password==='string','INVALID_INPUT');
  report.stage='PREFLIGHT';check(!fs.existsSync(run),'EXPORT_DIRECTORY_EXISTS');
  const disk=fs.statfsSync('D:/',{bigint:true});check(disk.bavail*disk.bsize>2n*1024n**3n,'INSUFFICIENT_DISK_SPACE');
  const manifest=JSON.parse(fs.readFileSync(cold+'/manifest.json','utf8'));check(manifest.files.length===294,'COLD_BACKUP_MANIFEST_CHANGED');
  for(const f of manifest.files){check(!path.isAbsolute(f.relative)&&!f.relative.split(/[\\/]/).includes('..'),'UNSAFE_BACKUP_PATH');check(await hashFile(path.join(cold,'data',f.relative))===f.sha256,'COLD_BACKUP_HASH_CHANGED');}
  const mainIndexBefore=await hashFile('C:/xampp/mysql/data/multi-master.info');
  db=await mariadb.createConnection({host:'127.0.0.1',port:3309,user:input.user,password:input.password,database:name,connectTimeout:5000,socketTimeout:120000,multipleStatements:false});
  await identity();await idle();await db.query('SET SESSION TRANSACTION READ ONLY');
  report.stage='INVENTORY_SOURCE';const before=await inventory();
  check(Object.keys(before.tables).length===39,'EXPECTED_39_BUSINESS_TABLES');
  fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/source-before.json',json(before),{flag:'wx'});
  report.objectCounts=Object.fromEntries(Object.entries(before.objects).map(([k,v])=>[k,Object.keys(v).length]));
  report.stage='EXPORT_DATABASE_3309';await identity();await idle();
  const file=run+'/dich_vu_sua_chua.sql';fs.closeSync(fs.openSync(file,'wx'));
  const dumped=spawnSync(base+'/mariadb-payment-3308/server/bin/mysqldump.exe',[
    '--no-defaults','--protocol=TCP','--host=127.0.0.1','--port=3309','--user='+input.user,
    '--single-transaction','--quick','--skip-lock-tables','--skip-add-locks','--skip-add-drop-table','--skip-disable-keys',
    '--routines','--events','--triggers','--hex-blob','--order-by-primary','--skip-dump-date','--default-character-set=utf8mb4',
    '--result-file='+file,name],{cwd:run,env:{...process.env,MYSQL_PWD:input.password},windowsHide:true,stdio:['ignore','ignore','pipe'],timeout:120000,maxBuffer:1048576});
  if(dumped.status!==0||dumped.error){
    report.dumpExitCode=dumped.status;
    const message=String(dumped.stderr??'');report.dumpErrorNumber=Number(message.match(/(?:Got error|Error):?\s*(\d+)/i)?.[1])||null;
    throw Error('LOGICAL_EXPORT_FAILED_STOP');
  }
  report.stage='VERIFY_EXPORTED_SQL';const bytesSql=fs.readFileSync(file),sql=bytesSql.toString('utf8');
  check(sql.includes('-- Dump completed'),'DUMP_INCOMPLETE');
  check(!/^\s*(?:USE\s|CREATE\s+DATABASE\b|DROP\s+DATABASE\b|(?:GRANT|REVOKE)\s|(?:CREATE|ALTER|DROP)\s+USER\b|SET\s+(?:@@)?GLOBAL\b)/mi.test(sql),'DUMP_SCOPE_REQUIRES_REVIEW');
  const dumpTables=new Set([...sql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(m=>m[1]));
  check(Object.keys(before.tables).every(n=>dumpTables.has(n)),'DUMP_TABLE_MISSING');
  check([...dumpTables].every(n=>n in before.tables||n in before.objects.views),'UNEXPECTED_DUMP_TABLE');
  report.backupFile=file;report.backupBytes=bytesSql.length;report.backupSha256=sha(bytesSql);
  fs.writeFileSync(file+'.sha256',report.backupSha256,{flag:'wx'});
  await idle();report.stage='RECHECK_SOURCE';const after=await inventory();check(json(before)===json(after),'SOURCE_CHANGED_DURING_EXPORT');
  fs.writeFileSync(run+'/source-after.json',json(after),{flag:'wx'});
  check(await hashFile('C:/xampp/mysql/data/multi-master.info')===mainIndexBefore,'MAIN_INDEX_CHANGED');
  for(const f of manifest.files)check(await hashFile(path.join(cold,'data',f.relative))===f.sha256,'COLD_BACKUP_CHANGED');
  Object.assign(report,{success:true,stage:'EXPORT_VERIFIED_RESTORE_PENDING',tablesVerified:39,indexCount:before.indexCount,
    foreignKeyCount:before.foreignKeyCount,sourceInventoryUnchanged:true,coldBackupFilesReverified:294,mainIndexUnchanged:true,
    objectsIncludedByDumpOptions:true,objectDefinitionsWillBeComparedAfterRestore:true});
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'CLEAN_LOGICAL_BACKUP_FAILED';if(Number.isInteger(e.errno))report.databaseErrorNumber=e.errno;
  const m=String(e.sqlMessage??'').match(/Got error\s+(\d+)\s+["']([^"'\r\n]{1,180})["']\s+from storage engine\s+['"]?Aria/i);
  if(m){report.ariaErrorNumber=Number(m[1]);report.ariaErrorMessage=m[2]}process.exitCode=1;
}finally{if(input)input.password='';await db?.end().catch(()=>{});fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/result.json',json(report),{flag:'wx'});
  console.log('Audit:',run+'/result.json');console.log(json(report));}
