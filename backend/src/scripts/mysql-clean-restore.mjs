// One-time restore into the explicitly prepared, clean 3311 instance only.
// Credentials arrive on stdin; no application configuration or .env is loaded.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const maria=createRequire('D:/DATN/backend/package.json')('mariadb');
const root='D:/DATN/.cache/mysql-clean-recovery/clean-2eb48593765e';
const exported='D:/DATN/.cache/mysql-clean-recovery/export-1796370122232_3c73f164ec';
const cold='D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';
const name='dich_vu_sua_chua', pipe='FixLinkClean_2eb48593765e';
const resume=process.argv.length===3&&process.argv[2]==='--resume-reviewed-fresh-accounts';
const resultFile=root+(resume?'/restore-resume-result.json':'/restore-result.json');
const check=(v,c)=>{if(!v)throw Error(c)};
const json=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?String(x):x,2);
const sha=v=>createHash('sha256').update(v).digest('hex');
const qi=v=>{check(/^[a-zA-Z0-9_]+$/.test(v),'UNSAFE_IDENTIFIER');return '`'+v+'`'};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const report={success:false,stage:'INPUT',port:3311,database:name,root,
  main3306Connected:false,otherInstancesConnected:false,source3309Written:false,
  migrationsRun:false,seedRun:false,systemTablesCopied:false,envFilesRead:false,
  businessDatabaseRestored:false,restartChecksPassed:0};
let input,db,child,mainBefore,backupManifest,lockOwned=false;
async function hash(file){const h=createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex')}
async function snapshot(directory){const out={};async function walk(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,entry.name);check(!entry.isSymbolicLink(),'UNEXPECTED_DATA_LINK');
  if(entry.isDirectory())await walk(file);else if(entry.isFile())out[path.relative(directory,file).replaceAll('\\','/')]=await hash(file);
}}await walk(directory);return out}
async function verifyCold(){for(const f of backupManifest.files){check(!path.isAbsolute(f.relative)&&!f.relative.split(/[\\/]/).includes('..'),'UNSAFE_BACKUP_PATH');
  check(await hash(path.join(cold,'data',f.relative))===f.sha256,'ORIGINAL_BACKUP_CHANGED');}}
async function portFree(){return new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port:3311});s.setTimeout(1000);
  s.once('connect',()=>{s.destroy();resolve(false)});s.once('error',e=>resolve(e.code==='ECONNREFUSED'));
  s.once('timeout',()=>{s.destroy();resolve(false)})})}
const normalize=v=>v.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase();
async function identity(conn=db,mode='tcp'){
  const [r]=await conn.query('SELECT @@port AS port,@@datadir AS dir,@@basedir AS base,VERSION() AS version,CURRENT_USER() AS account,@@event_scheduler AS scheduler');
  check(Number(r.port)===(mode==='pipe'?0:3311)&&normalize(r.dir)===normalize(root+'/data')&&normalize(r.base)===normalize(root+'/server')
    &&r.version.startsWith('10.4.32-MariaDB')&&r.scheduler==='OFF','CLEAN_INSTANCE_IDENTITY_REJECTED');
  return r;
}
async function connect(mode,password,user='root',database){return maria.createConnection({
  ...(mode==='pipe'?{socketPath:'\\\\.\\pipe\\'+pipe}:{host:'127.0.0.1',port:3311}),
  user,password,database,connectTimeout:2000,socketTimeout:120000,multipleStatements:false});}
function launch(mode){const logfile=root+'/'+mode+'-'+Date.now()+'.log';const fd=fs.openSync(logfile,'wx');
  try{child=spawn(root+'/server/bin/mysqld.exe',['--defaults-file='+root+'/'+mode+'.ini','--console'],{
    cwd:root,windowsHide:true,detached:true,stdio:['ignore',fd,fd]});child.unref();
    child.on('error',()=>{report.launchError=true});report.instancePid=child.pid;
  }finally{fs.closeSync(fd)}}
async function ready(mode,password){for(let i=0;i<50;i++){
  check(!report.launchError&&child.exitCode===null,'CLEAN_SERVER_EXITED');
  try{const c=await connect(mode,password);await identity(c,mode);return c}catch(e){
    if(e.message==='CLEAN_INSTANCE_IDENTITY_REJECTED'||e.errno===1045)throw e;
    await delay(200);
  }}throw Error('CLEAN_SERVER_START_TIMEOUT')}
async function shutdown(mode){await identity(db,mode);await db.query('SHUTDOWN');await db.end().catch(()=>{});db=null;
  for(let i=0;i<60;i++){if(child.exitCode!==null){check(child.exitCode===0,'CLEAN_SHUTDOWN_EXIT_FAILED');check(await portFree(),'CLEAN_PORT_NOT_RELEASED');return}await delay(200)}
  throw Error('CLEAN_SHUTDOWN_TIMEOUT');}
async function systemCheck(){const tables=await db.query("SELECT TABLE_NAME AS name,TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA='mysql' ORDER BY TABLE_NAME");
  let n=0;for(const t of tables){report.currentObject='mysql.'+t.name;
    await db.query('SELECT * FROM mysql.'+qi(t.name)); // Read in memory only; never log credentials/privilege contents.
    if(t.type==='BASE TABLE'){const status=await db.query('CHECK TABLE mysql.'+qi(t.name)+' EXTENDED');
      check(status.every(r=>!['error','warning'].includes(String(r.Msg_type).toLowerCase())),'FRESH_SYSTEM_TABLE_CHECK_FAILED');}
    n++;
  }delete report.currentObject;report.systemTablesVerified=n;
}
async function inventory(){const [schema]=await db.query('SELECT DEFAULT_CHARACTER_SET_NAME AS charset,DEFAULT_COLLATION_NAME AS collation FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?',[name]);
  const output={schema,tables:{},objects:{views:{},routines:{},triggers:{},events:{}}};
  const tables=await db.query('SELECT TABLE_NAME AS name,ENGINE AS engine,TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME',[name]);
  for(const t of tables){report.currentObject=t.name;check(t.type==='BASE TABLE'&&t.engine==='InnoDB','RESTORED_TABLE_TYPE_MISMATCH');
    const [count]=await db.query('SELECT COUNT(*) AS n FROM '+qi(name)+'.'+qi(t.name));
    const [sum]=await db.query('CHECKSUM TABLE '+qi(name)+'.'+qi(t.name)+' EXTENDED');
    const [ddl]=await db.query('SHOW CREATE TABLE '+qi(name)+'.'+qi(t.name));check(sum.Checksum!=null,'BUSINESS_CHECKSUM_UNAVAILABLE');
    output.tables[t.name]={engine:t.engine,rows:String(count.n),checksum:String(sum.Checksum),structureSha256:sha(ddl['Create Table'])};
  }
  for(const [table,field] of [['ROUTINES','ROUTINE_SCHEMA'],['TRIGGERS','TRIGGER_SCHEMA'],['EVENTS','EVENT_SCHEMA']]){
    const [r]=await db.query('SELECT COUNT(*) AS n FROM information_schema.'+table+' WHERE '+field+'=?',[name]);check(Number(r.n)===0,'UNEXPECTED_DATABASE_OBJECT');}
  const [idx]=await db.query('SELECT COUNT(*) AS n FROM (SELECT TABLE_NAME,INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? GROUP BY TABLE_NAME,INDEX_NAME) AS indexes_list',[name]);
  const [fk]=await db.query('SELECT COUNT(*) AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?',[name]);
  output.indexCount=String(idx.n);output.foreignKeyCount=String(fk.n);delete report.currentObject;return output;
}
async function verifyBusiness(){const actual=await inventory();const expected=JSON.parse(fs.readFileSync(exported+'/source-before.json','utf8'));
  const differences=Object.keys({...expected.tables,...actual.tables}).filter(t=>json(expected.tables[t])!==json(actual.tables[t]));
  report.differingTables=differences;check(json(actual)===json(expected),'RESTORED_INVENTORY_MISMATCH');
  fs.writeFileSync(root+'/restored-inventory-'+report.restartChecksPassed+'.json',json(actual),{flag:'wx'});
  report.tablesVerified=Object.keys(actual.tables).length;report.indexCount=actual.indexCount;report.foreignKeyCount=actual.foreignKeyCount;
}
async function runtimeCheck(){const c=await connect('tcp',input.runtimePassword,'fixlink_runtime',name);
  try{await identity(c);const [r]=await c.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=?',[name]);check(Number(r.n)===39,'RUNTIME_READ_FAILED');
    await c.beginTransaction();await c.query('SELECT 1');await c.rollback();
  }finally{await c.end()}
  const permissions=await db.query("SELECT PRIVILEGE_TYPE AS permission FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE=? AND TABLE_SCHEMA=? ORDER BY PRIVILEGE_TYPE",["'fixlink_runtime'@'127.0.0.1'",name]);
  check(permissions.map(r=>r.permission).join(',')==='DELETE,INSERT,SELECT,UPDATE','RUNTIME_GRANTS_MISMATCH');
  report.runtimeAuthenticated=true;report.runtimePrivileges=['DELETE','INSERT','SELECT','UPDATE'];
}
try{
  const buffers=[];let length=0;for await(const b of process.stdin){length+=b.length;check(length<=8192,'INPUT_TOO_LARGE');buffers.push(b)}
  const bytes=Buffer.concat(buffers);try{input=JSON.parse(bytes.toString('utf8'))}finally{bytes.fill(0);buffers.forEach(b=>b.fill(0))}
  check(typeof input.rootPassword==='string'&&input.rootPassword.length>=12&&typeof input.runtimePassword==='string'&&input.runtimePassword.length>=12
    &&input.rootPassword!==input.runtimePassword,'NEW_PASSWORD_REQUIREMENTS_NOT_MET');
  check(!fs.existsSync(resultFile),'ONE_TIME_RESTORE_ALREADY_ATTEMPTED');
  if(resume){const prior=JSON.parse(fs.readFileSync(root+'/restore-result.json','utf8'));
    check(prior.success===false&&prior.stage==='SECURE_NEW_ROOT_VIA_PIPE'&&prior.code==='FRESH_ACCOUNTS_REQUIRE_REVIEW'
      &&prior.businessDatabaseRestored===false&&!prior.rootPasswordConfigured&&prior.systemTablesVerified===31&&prior.instancePid===40376,
      'PREVIOUS_STOP_NOT_ELIGIBLE_FOR_REVIEWED_RESUME');}
  else check(process.argv.length===2,'UNSUPPORTED_ARGUMENT');
  fs.closeSync(fs.openSync(root+(resume?'/restore-resume.lock':'/restore.lock'),'wx'));lockOwned=true;
  report.stage='PREFLIGHT';const prepared=JSON.parse(fs.readFileSync(root+'/prepare-result.json','utf8'));
  check(prepared.success&&prepared.root===root&&prepared.port===3311&&!prepared.serverStarted,'PREPARED_INSTANCE_MISMATCH');
  check(await portFree(),'PORT_3311_ALREADY_IN_USE');
  check(await hash(exported+'/dich_vu_sua_chua.sql')==='284cf5b5f3032cd43798af32bd0eb15c2447652cf3baeffbe7b1462a17adfcfe','SQL_BACKUP_CHANGED');
  backupManifest=JSON.parse(fs.readFileSync(cold+'/manifest.json','utf8'));check(backupManifest.files.length===294,'BACKUP_MANIFEST_MISMATCH');await verifyCold();
  mainBefore=await snapshot('C:/xampp/mysql/data');
  if(resume)check(json(mainBefore)===fs.readFileSync(root+'/main-files-before.json','utf8'),'MAIN_CHANGED_SINCE_FIRST_ATTEMPT');
  else fs.writeFileSync(root+'/main-files-before.json',json(mainBefore),{flag:'wx'});
  report.stage='SECURE_NEW_ROOT_VIA_PIPE';launch('pipe');db=await ready('pipe','');check(await portFree(),'TCP_ENABLED_BEFORE_PASSWORD');
  await systemCheck();const users=await db.query("SELECT User AS user,Host AS host,JSON_VALUE(Priv,'$.account_locked') AS locked FROM mysql.global_priv");
  const allowedHosts=['localhost','127.0.0.1','::1',os.hostname().toLowerCase()];
  const rootUsers=users.filter(u=>u.user==='root');
  check(users.length===5&&rootUsers.length===4&&rootUsers.every(u=>allowedHosts.includes(u.host.toLowerCase()))
    &&new Set(rootUsers.map(u=>u.host.toLowerCase())).size===4
    &&users.filter(u=>u.user==='mariadb.sys'&&u.host==='localhost'&&['1','true'].includes(String(u.locked))).length===1,'FRESH_ACCOUNTS_REQUIRE_REVIEW');
  const [absent]=await db.query('SELECT COUNT(*) AS n FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?',[name]);
  check(Number(absent.n)===0,'BUSINESS_DATABASE_UNEXPECTEDLY_EXISTS');
  report.freshAccountsReviewed=true;report.systemDefinerPreservedLocked=true;
  for(const u of rootUsers){await identity(db,'pipe');await db.query("SET PASSWORD FOR 'root'@'"+u.host.replaceAll("'","''")+"'=PASSWORD(?)",[input.rootPassword]);}
  await db.end();db=await connect('pipe',input.rootPassword);await identity(db,'pipe');report.rootPasswordConfigured=true;
  await shutdown('pipe');
  report.stage='START_CLEAN_TCP_3311';launch('tcp');db=await ready('tcp',input.rootPassword);await systemCheck();
  const existing=await db.query('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME=?',[name]);check(existing.length===0,'RESTORE_TARGET_ALREADY_EXISTS');
  const baseline=JSON.parse(fs.readFileSync(exported+'/source-before.json','utf8'));
  check(baseline.schema.charset==='utf8mb4'&&baseline.schema.collation==='utf8mb4_unicode_ci','SOURCE_CHARSET_REQUIRES_REVIEW');
  report.stage='RESTORE_BUSINESS_SQL';await identity();await db.query('CREATE DATABASE '+qi(name)+' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await identity();await db.query('USE '+qi(name));await db.importFile({file:exported+'/dich_vu_sua_chua.sql'});
  report.businessDatabaseRestored=true;report.stage='VERIFY_BUSINESS_RESTORE';await verifyBusiness();
  report.stage='CREATE_LOCAL_RUNTIME_ACCESS';await identity();await db.query("CREATE USER 'fixlink_runtime'@'127.0.0.1' IDENTIFIED BY ?",[input.runtimePassword]);
  await identity();await db.query("GRANT SELECT,INSERT,UPDATE,DELETE ON "+qi(name)+".* TO 'fixlink_runtime'@'127.0.0.1'");await runtimeCheck();
  for(let i=0;i<2;i++){report.stage='RESTART_CHECK_'+(i+1);await shutdown('tcp');launch('tcp');db=await ready('tcp',input.rootPassword);
    report.restartChecksPassed++;await systemCheck();await verifyBusiness();await runtimeCheck();}
  report.stage='VERIFY_PRESERVATION';await verifyCold();check(json(await snapshot('C:/xampp/mysql/data'))===json(mainBefore),'MAIN_FILES_CHANGED');
  check(await hash(exported+'/dich_vu_sua_chua.sql')==='284cf5b5f3032cd43798af32bd0eb15c2447652cf3baeffbe7b1462a17adfcfe','SQL_BACKUP_CHANGED');
  report.mainFilesUnchanged=true;report.coldBackupFilesReverified=294;report.stage='FINAL_CLEAN_SHUTDOWN';await shutdown('tcp');
  Object.assign(report,{success:true,stage:'CLEAN_RESTORE_AND_RESTART_VERIFIED',serverRunning:false,
    mainCutoverPerformed:false,permissionRecoveryComplete:false,
    permissionNotice:'Original database-server accounts/grants were not copied. Fresh local root and CRUD-only fixlink_runtime configured; application account records preserved in 39 business tables.'});
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'CLEAN_RESTORE_STOP';if(Number.isInteger(e.errno))report.databaseErrorNumber=e.errno;
  const m=String(e.sqlMessage??'').match(/Got error\s+(\d+)\s+["']([^"'\r\n]{1,120})["']\s+from storage engine\s+['"]?Aria/i);
  if(m){report.ariaErrorNumber=m[1];report.ariaErrorMessage=m[2]}report.serverMayStillBeRunning=Boolean(child&&child.exitCode===null);process.exitCode=1;
}finally{if(input){input.rootPassword='';input.runtimePassword=''}await db?.end().catch(()=>{});
  if(lockOwned)fs.writeFileSync(resultFile,json(report),{flag:'wx'});
  console.log('Audit: '+resultFile);console.log(json(report));}
