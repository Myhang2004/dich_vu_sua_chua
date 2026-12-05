// Authenticated checks and two controlled boots of ONLY the disposable lab 3310.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {createRequire} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
const root='D:/DATN/.cache/aria-lab/c72c718709f3';
const copy='D:/DATN/.cache/mysql-recovery-clone/1796365849271_60d5cab005';
const baseline=JSON.parse(fs.readFileSync(copy+'/verification-1796366066668_c689e34f/business-inventory.json','utf8'));
const mariadb=createRequire('D:/DATN/backend/package.json')('mariadb');
const run=path.join(root,`sql-check-${Date.now()}_${randomBytes(4).toString('hex')}`);
const report={success:false,main3306Connected:false,test3308Connected:false,recovery3309Written:false,
  mainWritten:false,backupWritten:false,migrationRun:false,additionalRepairs:false,port:3310,
  permissionRecoveryAccepted:false,expectedPrivilegeRecordsFromOldHeader:5,bootChecks:[]};
const check=(v,c)=>{if(!v)throw Error(c)};
const quote=s=>{check(/^[A-Za-z0-9_]+$/.test(s),'UNSAFE_NAME');return '`'+s+'`'};
let input,db,child,logFd;
async function isClosed(){return new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port:3310});s.setTimeout(1000);s.once('connect',()=>{s.destroy();resolve(false)});s.once('error',e=>resolve(e.code==='ECONNREFUSED'));s.once('timeout',()=>{s.destroy();resolve(false)})})}
async function connect(){
  const c=await mariadb.createConnection({host:'127.0.0.1',port:3310,user:input.user,password:input.password,database:'dich_vu_sua_chua',connectTimeout:1500,socketTimeout:60000,multipleStatements:false});
  try{const [r]=await c.query('SELECT @@port AS port,@@datadir AS dir,VERSION() AS version,@@read_only AS readonly');
    check(Number(r.port)===3310&&r.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()===(root+'/data').toLowerCase()
      &&r.version.startsWith('10.4.32-MariaDB')&&Number(r.readonly)===1,'WRONG_LAB_IDENTITY');return c;
  }catch(e){await c.end().catch(()=>{});throw e}
}
async function boot(n){
  check(await isClosed(),'LAB_PORT_IN_USE');
  logFd=fs.openSync(run+`/boot-${n}.log`,'wx');
  child=spawn('D:/DATN/.cache/mariadb-payment-3308/server/bin/mysqld.exe',['--defaults-file='+root+'/my.ini','--console'],{cwd:root,windowsHide:true,stdio:['ignore',logFd,logFd]});
  child.on('error',()=>{});
  const deadline=Date.now()+25000;
  while(Date.now()<deadline){check(child.exitCode===null,'LAB_SERVER_EXITED');
    try{return await connect()}catch(e){if(e.code==='ER_ACCESS_DENIED_ERROR'||e.message==='WRONG_LAB_IDENTITY')throw e;
      if(!['ECONNREFUSED','ER_CONNECTION_TIMEOUT','ER_SOCKET_UNEXPECTED_CLOSE'].includes(e.code))throw e;}
    await new Promise(r=>setTimeout(r,400));
  }throw Error('LAB_START_TIMEOUT');
}
async function stop(){
  // Re-assert identity on the very connection receiving SHUTDOWN.
  const [r]=await db.query('SELECT @@port AS port,@@datadir AS dir');
  check(Number(r.port)===3310&&r.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()===(root+'/data').toLowerCase(),'STOP_IDENTITY_MISMATCH');
  await db.query('SHUTDOWN');await db.end().catch(()=>{});db=null;
  const deadline=Date.now()+20000;while(Date.now()<deadline){if(child.exitCode!==null&&await isClosed()){fs.closeSync(logFd);logFd=null;return}await new Promise(r=>setTimeout(r,250))}
  throw Error('LAB_SHUTDOWN_NOT_CONFIRMED');
}
try{
  const chunks=[];let size=0;for await(const b of process.stdin){const p=Buffer.from(b);size+=p.length;check(size<=8192,'INPUT_TOO_LARGE');chunks.push(p)}const bytes=Buffer.concat(chunks);
  try{input=JSON.parse(bytes.toString('utf8'))}finally{bytes.fill(0);chunks.forEach(b=>b.fill(0))}
  check(typeof input.user==='string'&&/^[A-Za-z0-9_]+$/.test(input.user)&&typeof input.password==='string','INVALID_INPUT');
  check(JSON.parse(fs.readFileSync(root+'/repair-result.json','utf8')).repairExitCode===0,'LAB_REPAIR_NOT_RECORDED');
  fs.mkdirSync(run,{recursive:true});
  // Expected failure, recorded with the exact safe Aria error phrase. No repair of 3309.
  const original=await mariadb.createConnection({host:'127.0.0.1',port:3309,user:input.user,password:input.password,connectTimeout:2000,socketTimeout:30000});
  try{
    const [r]=await original.query('SELECT @@port AS port,@@datadir AS dir');check(Number(r.port)===3309&&r.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()===(copy+'/data').toLowerCase(),'WRONG_RECOVERY_COPY');
    await original.query('SET SESSION TRANSACTION READ ONLY');
    try{await original.query('SELECT SUM(OCTET_LENGTH(Select_priv)) AS aggregateCheck FROM mysql.db');report.originalDbScanUnexpectedlySucceeded=true}
    catch(e){check(e.errno===1030,'UNEXPECTED_ORIGINAL_ERROR');report.originalDatabaseErrorNumber=e.errno;
      const m=String(e.sqlMessage??'').match(/Got error\s+(\d+)\s+["']([^"'\r\n]{1,180})["']\s+from storage engine\s+['"]?Aria/i);
      check(m,'ARIA_ERROR_DETAILS_NOT_AVAILABLE');report.ariaErrorNumber=Number(m[1]);report.storageEngineError=`Got error ${m[1]} "${m[2]}" from storage engine Aria`;
    }
  }finally{await original.end().catch(()=>{})}
  for(const n of [1,2]){
    db=await boot(n);await db.query('SET SESSION TRANSACTION READ ONLY');
    const tables=await db.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
    check(tables.length===39&&Object.keys(baseline).length===39,'BUSINESS_TABLE_SET_MISMATCH');
    for(const t of tables){check(baseline[t.name],'UNEXPECTED_BUSINESS_TABLE');const [count]=await db.query(`SELECT COUNT(*) AS n FROM ${quote(t.name)}`);const [sum]=await db.query(`CHECKSUM TABLE ${quote(t.name)} EXTENDED`);const [ddl]=await db.query(`SHOW CREATE TABLE ${quote(t.name)}`);
      check(String(count.n)===baseline[t.name].rows&&String(sum.Checksum)===baseline[t.name].checksum&&createHash('sha256').update(ddl['Create Table']).digest('hex')===baseline[t.name].structureSha256,'BUSINESS_TABLE_DIFFERENCE');}
    const systemTables=await db.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA='mysql' AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
    report.businessTablesMatched=39;
    for(const t of systemTables){report.currentSystemTable=t.name;await db.query(`SELECT COUNT(*) AS n FROM mysql.${quote(t.name)}`);const [sum]=await db.query(`CHECKSUM TABLE mysql.${quote(t.name)} EXTENDED`);check(sum.Checksum!==null&&sum.Checksum!==undefined,'SYSTEM_TABLE_CHECKSUM_FAILED');}
    delete report.currentSystemTable;
    const [priv]=await db.query('SELECT COUNT(*) AS n,SUM(OCTET_LENGTH(Select_priv)) AS scanned FROM mysql.db');
    const [accounts]=await db.query('SELECT COUNT(*) AS n,SUM(JSON_VALID(Priv)) AS validRows FROM mysql.global_priv');check(String(accounts.n)===String(accounts.validRows),'INVALID_ACCOUNT_JSON');
    const channels=await db.query('SHOW ALL SLAVES STATUS');check(channels.length===0,'REPLICATION_CHANNELS_FOUND');
    report.bootChecks.push({boot:n,businessTablesMatched:39,systemTablesChecksummed:systemTables.length,authenticated:true,accountRows:String(accounts.n),accountPrivilegeJsonValid:true,recoveredDbPrivilegeRows:String(priv.n),businessSelectSucceeded:true});
    await stop();report.bootChecks.at(-1).cleanShutdown=true;
  }
  report.success=true;report.validationCompleted=true;report.labStopped=true;
  report.recoveredDbPrivilegeRows=report.bootChecks[0].recoveredDbPrivilegeRows;
  report.reasonNotApproved='OLD_HEADER_5_RECORDS_VS_RECOVERED_2_PERMISSION_COMPLETENESS_UNPROVEN';
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'LAB_SQL_CHECK_FAILED';if(Number.isInteger(e.errno))report.databaseErrorNumber=e.errno;process.exitCode=1}
finally{
  if(input)input.password='';await db?.end().catch(()=>{});
  // On an unexpected error do not kill, reset or retry any server; report for manual review.
  report.labPid=child?.pid??null;report.labProcessExited=child?child.exitCode!==null:null;
  if(child&&child.exitCode===null)child.unref();
  if(logFd!==undefined&&logFd!==null)fs.closeSync(logFd);
  fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/result.json',JSON.stringify(report,null,2),{flag:'wx'});
  console.log('Audit:',run+'/result.json');console.log(JSON.stringify(report,null,2));
}
