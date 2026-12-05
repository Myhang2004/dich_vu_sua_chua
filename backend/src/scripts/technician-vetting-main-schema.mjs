// Explicitly approved, additive MAIN DDL only. Never imports .env/application or enables vetting.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
const root='D:/DATN', database='dich_vu_sua_chua';
const base=root+'/.cache/technician-vetting/main-preparation';
const backupDir=base+'/database-1796471218643_2814938260';
const cloneName='fixlink_vetting_restore_1796471218643_2814938260';
const expectedBackupHash='0178de8c34b1419972bb173212a1d1ebf6612f3f7e0782e116ad5dec7ef6fc98';
const expectedSqlHash='16897630f6c038cc8d2b00fcaff5f528944a6163d6656cff45d1ac20459d8ba6';
const columns=['vetting_documents','vetting_review_note','vetting_version','vetting_submitted_version','vetting_submitted_at','vetting_needs_additions'];
const sha=value=>createHash('sha256').update(value).digest('hex');
const json=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?String(v):v,2);
const check=(ok,code)=>{if(!ok)throw Error(code);};
const q=name=>{check(/^[a-zA-Z0-9_]+$/.test(name),'UNSAFE_IDENTIFIER');return '\x60'+name+'\x60';};
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const run=base+'/main-schema-'+Date.now()+'_'+randomBytes(5).toString('hex');
const report={success:false,stage:'ARTIFACTS',port:3306,database,vettingEnabled:false,
  test3308Connected:false,envFilesRead:false,envFilesChanged:false,externalApiCalled:false,
  prismaMigrationsRun:false,seedRun:false,schemaStarted:false,schemaApplied:false};
let db,input;
async function identity(connection){
 const [r]=await connection.query('SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir,VERSION() AS version');
 check(r.db===database&&Number(r.port)===3306&&r.version.startsWith('10.4.32-MariaDB')&&
 r.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()==='d:/fixlinkdata/mariadb-main/data','MAIN_IDENTITY_REJECTED');
}
async function closed(port){
 return new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port});s.setTimeout(2000);
 s.once('connect',()=>{s.destroy();resolve(false);});s.once('error',e=>{s.destroy();resolve(e.code==='ECONNREFUSED');});s.once('timeout',()=>{s.destroy();resolve(false);});});
}
async function idle(connection){
 check(await closed(3000)&&await closed(3001),'STOP_BACKENDS_FIRST');
 const [r]=await connection.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE DB=? AND ID<>CONNECTION_ID()',[database]);
 check(Number(r.n)===0,'CLOSE_DATABASE_CLIENTS_FIRST');
}
async function inventory(connection, database) {
  const tables = await connection.query("SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME", [database]);
  const out = {};
  for (const { name, engine } of tables) {
    check(engine === 'InnoDB', 'NON_INNODB_TABLE');
    const full = `${q(database)}.${q(name)}`;
    const [count] = await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
    const [sum] = await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
    const [ddl] = await connection.query(`SHOW CREATE TABLE ${full}`);
    check(sum.Checksum != null, 'CHECKSUM_UNAVAILABLE');
    out[name] = { rows: String(count.n), checksum: String(sum.Checksum), structureSha256: sha(ddl['Create Table']) };
  }
  return out;
}
async function profileColumns(connection) {
  return connection.query('SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS def, EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION', [database, 'technician_profiles']);
}
async function profileKeys(connection) {
  const indexes = await connection.query('SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME, SUB_PART, INDEX_TYPE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY INDEX_NAME,SEQ_IN_INDEX', [database, 'technician_profiles']);
  const keys = await connection.query('SELECT CONSTRAINT_NAME,COLUMN_NAME,ORDINAL_POSITION,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY CONSTRAINT_NAME,ORDINAL_POSITION', [database, 'technician_profiles']);
  return { indexes, keys };
}
async function rowDigest(connection, names) {
  const rows = await connection.query(`SELECT ${names.map(q).join(',')} FROM technician_profiles ORDER BY id`);
  // Hash only: personal data is never written to the audit/report.
  return sha(json(rows));
}

try{
 const backup=read(backupDir+'/result.json');
 check(backup.success&&backup.restoreVerified&&backup.mainDataUnchanged&&backup.existingTestUnchanged&&backup.mainReadOnly&&
 backup.mainPort===3306&&backup.mainDatabase===database&&backup.clonePort===3308&&backup.cloneDatabase===cloneName&&
 backup.tablesVerified===41&&!backup.migrationsRun&&!backup.vettingSqlApplied&&backup.backupSha256===expectedBackupHash,'BACKUP_AUDIT_REJECTED');
 check(sha(fs.readFileSync(backupDir+'/dich_vu_sua_chua-before-vetting.sql'))===expectedBackupHash,'BACKUP_HASH_MISMATCH');
 const rehearsalDir=base+'/rehearsals/1796471528708_f274398155';
 const rehearsal=read(rehearsalDir+'/result.json');
 check(rehearsal.success&&rehearsal.target===cloneName&&rehearsal.port===3308&&rehearsal.testsPassed===10&&
 rehearsal.tablesVerified===41&&rehearsal.oldProfileValuesUnchanged&&rehearsal.otherTablesUnchanged&&rehearsal.sourceTestUnchanged&&!rehearsal.main3306Connected,'REHEARSAL_AUDIT_REJECTED');
 const integration=read(base+'/integration/1796471799503_95b331d32c/result.json');
 check(integration.success&&integration.target===cloneName&&integration.port===3308&&integration.testsPassed===10&&
 integration.syntheticFixturesRemoved&&integration.oldRowsAndSchemaUnchanged&&!integration.main3306Connected,'INTEGRATION_AUDIT_REJECTED');
 const ddl=fs.readFileSync(root+'/backend/prisma/drafts/technician-vetting.sql','utf8');
 check(sha(ddl)===expectedSqlHash&&sha(fs.readFileSync(rehearsalDir+'/applied-draft.sql'))===expectedSqlHash,'REVIEWED_SQL_CHANGED');
 const statements=ddl.replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
 check(statements.length===1&&/^ALTER TABLE technician_profiles\s+/.test(statements[0]),'SQL_SCOPE_REJECTED');
 const baseline=read(backupDir+'/main-before.json');
 check(Object.keys(baseline).length===41&&baseline.technician_profiles,'BASELINE_REJECTED');
 if(process.argv.length===3&&process.argv[2]==='--plan-only'){
  console.log(json({success:true,mode:'PLAN_ONLY',databaseConnected:false,baselineTables:41,
   schemaTestsPassed:10,apiTestsPassed:10,backupHashVerified:true,sqlHashVerified:true,columnsToAdd:columns,vettingEnabled:false}));
 }else{
  check(process.argv.length===2,'UNEXPECTED_ARGUMENTS');
  const chunks=[];let size=0;
  for await(const chunk of process.stdin){const b=Buffer.from(chunk);chunks.push(b);size+=b.length;check(size<=8192,'INPUT_TOO_LARGE');}
  const bytes=Buffer.concat(chunks);
  try{input=JSON.parse(bytes.toString('utf8'));}finally{bytes.fill(0);chunks.forEach(b=>b.fill(0));}
  check(input.confirmation==='APPLY_VETTING_SCHEMA'&&typeof input.password==='string'&&input.password.length>0,'CONFIRMATION_OR_PASSWORD_MISSING');
  report.stage='PREFLIGHT';
  check(await closed(3000)&&await closed(3001),'STOP_BACKENDS_FIRST');
  const lockFile=backupDir+'/main-vetting-schema-attempt.lock';
  check(!fs.existsSync(lockFile),'PRIOR_SCHEMA_ATTEMPT_REQUIRES_REVIEW');
  const maria=createRequire(root+'/backend/package.json')('mariadb');
  db=await maria.createConnection({host:'127.0.0.1',port:3306,user:'root',password:input.password,database,
   multipleStatements:false,connectTimeout:5000,socketTimeout:120000,timezone:'+00:00'});
  input.password='';
  await identity(db);await db.query('SET SESSION TRANSACTION READ ONLY');await idle(db);
  assert.deepEqual(await inventory(db,database),baseline);
  const [objects]=await db.query(`SELECT (SELECT COUNT(*) FROM information_schema.VIEWS WHERE TABLE_SCHEMA=?)+
   (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=?)+
   (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=?)+
   (SELECT COUNT(*) FROM information_schema.EVENTS WHERE EVENT_SCHEMA=?) AS n`,[database,database,database,database]);
  check(Number(objects.n)===0,'STORED_OBJECTS_REQUIRE_REVIEW');
  const oldColumns=await profileColumns(db),oldNames=oldColumns.map(c=>c.name),oldKeys=await profileKeys(db);
  check(!oldNames.some(n=>n.startsWith('vetting_')),'COLUMNS_ALREADY_PRESENT');
  const oldDigest=await rowDigest(db,oldNames);
  fs.mkdirSync(run,{recursive:true});
  fs.writeFileSync(run+'/before.json',json(baseline),{flag:'wx'});
  fs.writeFileSync(run+'/applied-reviewed.sql',ddl,{flag:'wx'});
  await identity(db);await idle(db);
  // Retained on success or failure: DDL commits implicitly; never retry automatically.
  fs.writeFileSync(lockFile,json({run,expectedSqlHash}),{flag:'wx'});
  await db.query('SET SESSION TRANSACTION READ WRITE');
  await db.query("SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
  await db.query('SET SESSION check_constraint_checks=ON');
  await identity(db);await idle(db);report.stage='APPLY_REVIEWED_SCHEMA';report.schemaStarted=true;
  await db.query(statements[0]);report.schemaApplied=true;
  await db.query('SET SESSION TRANSACTION READ ONLY');await identity(db);
  report.stage='VERIFY_OLD_DATA_AND_SCHEMA';
  const afterColumns=await profileColumns(db);
  assert.deepEqual(afterColumns.filter(c=>!columns.includes(c.name)),oldColumns);
  assert.deepEqual(afterColumns.filter(c=>columns.includes(c.name)).map(c=>c.name),columns);
  check(afterColumns.filter(c=>columns.includes(c.name)).every(c=>c.nullable==='YES'&&(c.def===null||c.def==='NULL')),'NEW_COLUMNS_NOT_NULLABLE');
  assert.deepEqual(await profileKeys(db),oldKeys);
  check(await rowDigest(db,oldNames)===oldDigest,'OLD_PROFILE_VALUES_CHANGED');
  const [nonNull]=await db.query('SELECT COUNT(*) AS n FROM technician_profiles WHERE '+columns.map(n=>q(n)+' IS NOT NULL').join(' OR '));
  check(Number(nonNull.n)===0,'LEGACY_FIELDS_NOT_NULL');
  // Compare canonical CREATE with tested clone, ignoring sequence values only.
  const expected=read(base+'/integration/1796471799503_95b331d32c/clone-before.json');
  const [ddlAfter]=await db.query('SHOW CREATE TABLE technician_profiles');
  check(sha(ddlAfter['Create Table'].replace(/AUTO_INCREMENT=\d+\s*/g,''))===expected.technician_profiles.structure,'SCHEMA_DIFFERS_FROM_TESTED_CLONE');
  const after=await inventory(db,database);
  check(Object.keys(after).length===41,'TABLE_COUNT_CHANGED');
  for(const name of Object.keys(baseline)){
   if(name!=='technician_profiles')assert.deepEqual(after[name],baseline[name]);
   else check(after[name].rows===baseline[name].rows,'PROFILE_COUNT_CHANGED');
  }
  await idle(db);
  fs.writeFileSync(run+'/after.json',json(after),{flag:'wx'});
  report.tablesVerified=41;report.otherTablesUnchanged=true;report.oldProfileValuesUnchanged=true;
  report.newColumnsAllNull=true;report.schemaVerified=true;report.success=true;report.stage='COMPLETE';
 }
}catch(error){
 report.code=error instanceof Error&&/^[A-Z][A-Z0-9_]+$/.test(error.message)?error.message:'VETTING_MAIN_SCHEMA_STOP';
 if(Number.isInteger(error?.errno))report.databaseErrorNumber=error.errno;
 process.exitCode=1;
}finally{
 if(input)input.password='';
 await db?.end().catch(()=>{});
 if(!process.argv.includes('--plan-only')||process.exitCode){
  fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/result.json',json(report),{flag:'wx'});
  console.log('Audit:',run+'/result.json');console.log(json(report));
  if(!report.success)console.error('STOPPED. Do not rerun, reset, repair or migrate. Return to chat.');
 }
}
