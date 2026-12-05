// Reads the already-running disposable 3310. Does not start/stop/repair any server.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
const root='D:/DATN/.cache/aria-lab/c72c718709f3';
const mariadb=createRequire('D:/DATN/backend/package.json')('mariadb');
const run=path.join(root,`system-diagnosis-${Date.now()}_${randomBytes(4).toString('hex')}`);
const report={success:false,diagnosticOnly:true,readOnly:true,port:3310,main3306Connected:false,
  otherInstancesConnected:false,repairRun:false,migrationRun:false,serviceStarted:false,serviceStopped:false,systemTables:[]};
const check=(v,c)=>{if(!v)throw Error(c)};
const q=s=>{check(/^[A-Za-z0-9_]+$/.test(s),'UNSAFE_NAME');return '`'+s+'`'};
let input,db;
try{
  const chunks=[];let size=0;for await(const b of process.stdin){const p=Buffer.from(b);size+=p.length;check(size<=8192,'INPUT_TOO_LARGE');chunks.push(p)}const bytes=Buffer.concat(chunks);
  try{input=JSON.parse(bytes.toString('utf8'))}finally{bytes.fill(0);chunks.forEach(b=>b.fill(0))}
  check(typeof input.user==='string'&&/^[A-Za-z0-9_]+$/.test(input.user)&&typeof input.password==='string','INVALID_INPUT');
  db=await mariadb.createConnection({host:'127.0.0.1',port:3310,user:input.user,password:input.password,database:'dich_vu_sua_chua',connectTimeout:3000,socketTimeout:60000,multipleStatements:false});
  const [identity]=await db.query('SELECT @@port AS port,@@datadir AS dir,VERSION() AS version,@@read_only AS readonly');
  check(Number(identity.port)===3310&&identity.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()===(root+'/data').toLowerCase()
    &&identity.version.startsWith('10.4.32-MariaDB')&&Number(identity.readonly)===1,'WRONG_LAB_IDENTITY');
  await db.query('SET SESSION TRANSACTION READ ONLY');
  const baseline=JSON.parse(fs.readFileSync('D:/DATN/.cache/mysql-recovery-clone/1796365849271_60d5cab005/verification-1796366066668_c689e34f/business-inventory.json','utf8'));
  const business=await db.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
  check(business.length===39&&Object.keys(baseline).length===39,'BUSINESS_TABLE_SET_DIFFERENT');
  for(const t of business){const [count]=await db.query(`SELECT COUNT(*) AS n FROM ${q(t.name)}`);const [sum]=await db.query(`CHECKSUM TABLE ${q(t.name)} EXTENDED`);const [ddl]=await db.query(`SHOW CREATE TABLE ${q(t.name)}`);
    check(baseline[t.name]&&String(count.n)===baseline[t.name].rows&&String(sum.Checksum)===baseline[t.name].checksum&&createHash('sha256').update(ddl['Create Table']).digest('hex')===baseline[t.name].structureSha256,'BUSINESS_TABLE_DIFFERENCE');}
  report.businessTablesMatched=39;
  const tables=await db.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA='mysql' AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME");
  for(const t of tables){const entry={table:t.name,engine:t.engine};report.systemTables.push(entry);
    const [ddl]=await db.query(`SHOW CREATE TABLE mysql.${q(t.name)}`);entry.structureReadable=typeof ddl['Create Table']==='string';
    const [count]=await db.query(`SELECT COUNT(*) AS n FROM mysql.${q(t.name)}`);entry.countReadable=true;entry.rows=String(count.n);
    const [sum]=await db.query(`CHECKSUM TABLE mysql.${q(t.name)} EXTENDED`);
    const warnings=await db.query('SHOW WARNINGS');
    entry.checksumAvailable=sum?.Checksum!==undefined&&sum.Checksum!==null;
    entry.warningCodes=warnings.map(w=>Number(w.Code));
    entry.warningMessages=warnings.map(w=>String(w.Message)).filter(s=>/^(You can('|’)t use locks with log tables|The storage engine for the table doesn('|’)t support)/i.test(s));
    // Keep the first unresolved table and its identity; do not continue blindly.
    if(!entry.checksumAvailable){report.firstUnresolvedTable=entry.table;break;}
  }
  for(const [table,expr] of Object.entries({db:'OCTET_LENGTH(Select_priv)',tables_priv:'OCTET_LENGTH(Table_priv)',columns_priv:'OCTET_LENGTH(Column_priv)',global_priv:'JSON_VALID(Priv)'})){
    report.currentPrivilegeTable=table;
    const [r]=await db.query(`SELECT COUNT(*) AS n,SUM(${expr}) AS validated FROM mysql.${q(table)}`);
    (report.privilegeFullScans??=[]).push({table,rows:String(r.n),fullScanReadable:true});
  }
  delete report.currentPrivilegeTable;
  report.authenticated=true;report.permissionRecoveryAccepted=false;
  report.success=true;report.meaning='DIAGNOSIS_RECORDED_NOT_MAIN_RECOVERY_APPROVED';
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'LAB_SYSTEM_DIAGNOSIS_FAILED';if(Number.isInteger(e.errno))report.databaseErrorNumber=e.errno;process.exitCode=1}
finally{
  if(input)input.password='';await db?.end().catch(()=>{});fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/result.json',JSON.stringify(report,null,2),{flag:'wx'});
  const {systemTables,...summary}=report;summary.systemTablesChecked=systemTables.length;summary.unresolvedTables=systemTables.filter(t=>!t.checksumAvailable);
  console.log('Audit:',run+'/result.json');console.log(JSON.stringify(summary,null,2));
}
