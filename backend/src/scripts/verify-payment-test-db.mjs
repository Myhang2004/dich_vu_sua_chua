// Read-only verification after preparation stops. Does not repair or migrate.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mariadb from 'mariadb';
import dotenv from 'dotenv';
const root=path.resolve(import.meta.dirname,'../../..');
const qi=value=>'`'+value.replaceAll('`','``')+'`';
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
let connection;
try {
  const line=fs.readFileSync(path.join(root,'backend/.env'),'utf8').split(/\r?\n/).find(value=>/^\s*DATABASE_URL\s*=/.test(value));
  if(!line)throw new Error('Missing source configuration');
  const url=new URL(dotenv.parse(line).DATABASE_URL);
  const source=decodeURIComponent(url.pathname.slice(1)),target='fixlink_payment_test';
  if(source!=='dich_vu_sua_chua'||!['localhost','127.0.0.1'].includes(url.hostname))throw new Error('Unexpected source');
  connection=await mariadb.createConnection({host:url.hostname,port:Number(url.port||3306),user:decodeURIComponent(url.username),password:decodeURIComponent(url.password),connectTimeout:5000});
  const directories=fs.readdirSync(path.join(root,'.cache/payment-db-test')).sort();
  const original=JSON.parse(fs.readFileSync(path.join(root,'.cache/payment-db-test',directories[0],'source-before.json'),'utf8'));
  async function snapshot(database){
    const rows=await connection.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE=\'BASE TABLE\' ORDER BY TABLE_NAME',[database]);
    const result={};
    for(const {TABLE_NAME:table} of rows){
      const full=qi(database)+'.'+qi(table);
      const [count]=await connection.query(`SELECT COUNT(*) AS n FROM ${full}`);
      const [checksum]=await connection.query(`CHECKSUM TABLE ${full} EXTENDED`);
      const [ddl]=await connection.query(`SHOW CREATE TABLE ${full}`);
      result[table]={rows:String(count.n),checksum:String(checksum.Checksum),ddlHash:hash(ddl['Create Table'])};
    }
    return result;
  }
  const sourceNow=await snapshot(source),testNow=await snapshot(target);
  const sourceUnchanged=JSON.stringify(sourceNow)===JSON.stringify(original);
  const restoredCopyMatches=JSON.stringify(testNow)===JSON.stringify(original);
  const migrations={};
  for(const database of [source,target]){
    const [row]=await connection.query(`SELECT COUNT(*) AS n FROM ${qi(database)}._prisma_migrations WHERE migration_name=?`,['20261116090000_payment_foundation']);
    migrations[database]=Number(row.n);
  }
  const backups=fs.readdirSync(path.join(root,'.cache/db-backups')).filter(name=>name.startsWith(source+'-')&&name.endsWith('.sql')).map(name=>{
    const file=path.join(root,'.cache/db-backups',name);
    return {path:path.relative(root,file),bytes:fs.statSync(file).size,sha256:hash(fs.readFileSync(file))};
  });
  const report={sourceUnchanged,restoredCopyMatches,tableCount:Object.keys(sourceNow).length,migrationAppliedCounts:migrations,backups};
  fs.writeFileSync(path.join(root,'.cache/payment-db-test/verification-report.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
  if(!sourceUnchanged||!restoredCopyMatches)process.exitCode=1;
}catch(error){console.error(JSON.stringify({stopped:true,code:error?.code,errno:error?.errno,reason:'Read-only verification failed; sensitive details suppressed'}));process.exitCode=1;}
finally{if(connection)await connection.end();}
