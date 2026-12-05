// Read-only SQL verification of the recovered MAIN instance. No .env or external API calls.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const maria=createRequire('D:/DATN/backend/package.json')('mariadb');
const base='D:/DATN/.cache/xampp-main-integration';
const active=JSON.parse(fs.readFileSync(base+'/active.json','utf8'));
const result={success:false,stage:'INPUT',port:3306,database:'dich_vu_sua_chua',migrationsRun:false,seedRun:false,businessSqlWritten:false};
const check=(v,c)=>{if(!v)throw Error(c)};
const qi=v=>{check(/^[a-zA-Z0-9_]+$/.test(v),'UNSAFE_IDENTIFIER');return '`'+v+'`'};
const json=v=>JSON.stringify(v,(_k,x)=>typeof x==='bigint'?String(x):x,2);
const sha=v=>createHash('sha256').update(v).digest('hex');
let input,root,runtime;
async function identity(c){const [r]=await c.query('SELECT DATABASE() AS db,@@port AS port,@@datadir AS dir,VERSION() AS version');
 check(r.db==='dich_vu_sua_chua'&&Number(r.port)===3306&&r.dir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()==='d:/fixlinkdata/mariadb-main/data'&&r.version.startsWith('10.4.32-MariaDB'),'RECOVERED_MAIN_IDENTITY_MISMATCH');}
try{
 const chunks=[];let size=0;for await(const b of process.stdin){size+=b.length;check(size<=8192,'INPUT_TOO_LARGE');chunks.push(b)}const bytes=Buffer.concat(chunks);
 try{input=JSON.parse(bytes.toString('utf8'))}finally{bytes.fill(0);chunks.forEach(b=>b.fill(0))}
 check(typeof input.rootPassword==='string'&&typeof input.runtimePassword==='string','INVALID_INPUT');
 const applied=JSON.parse(fs.readFileSync(active.run+'/admin-apply-result.json','utf8'));check(applied.success&&applied.service==='FixLinkMariaDBMain','XAMPP_SERVICE_NOT_CONFIGURED');
 result.stage='AUTHENTICATE_ROOT';root=await maria.createConnection({host:'127.0.0.1',port:3306,user:'root',password:input.rootPassword,database:'dich_vu_sua_chua',connectTimeout:4000,socketTimeout:120000});await identity(root);
 await root.query('SET SESSION TRANSACTION READ ONLY');
 result.stage='VERIFY_39_BUSINESS_TABLES';const expected=JSON.parse(fs.readFileSync('D:/DATN/.cache/mysql-clean-recovery/export-1796370122232_3c73f164ec/source-before.json','utf8'));
 const tables=await root.query("SELECT TABLE_NAME AS name,ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA='dich_vu_sua_chua' ORDER BY TABLE_NAME");
 check(tables.length===39,'EXPECTED_39_TABLES');const differences=[];
 for(const t of tables){result.currentTable=t.name;const [r]=await root.query('SELECT COUNT(*) AS n FROM '+qi(t.name));const [s]=await root.query('CHECKSUM TABLE '+qi(t.name)+' EXTENDED');const [d]=await root.query('SHOW CREATE TABLE '+qi(t.name));
  if(json({engine:t.engine,rows:String(r.n),checksum:String(s.Checksum),structureSha256:sha(d['Create Table'])})!==json(expected.tables[t.name]))differences.push(t.name);
 }delete result.currentTable;result.differingTables=differences;check(!differences.length,'BUSINESS_BASELINE_DIFFERS');
 const [idx]=await root.query("SELECT COUNT(*) AS n FROM (SELECT TABLE_NAME,INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='dich_vu_sua_chua' GROUP BY TABLE_NAME,INDEX_NAME) AS indexes_list");
 const [fk]=await root.query("SELECT COUNT(*) AS n FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='dich_vu_sua_chua'");check(Number(idx.n)===142&&Number(fk.n)===62,'INDEX_OR_FOREIGN_KEY_MISMATCH');
 result.stage='READ_FRESH_SYSTEM_TABLES';const system=await root.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA='mysql'");
 for(const t of system){result.currentTable='mysql.'+t.name;await root.query('SELECT * FROM mysql.'+qi(t.name));}delete result.currentTable;
 result.stage='AUTHENTICATE_RUNTIME';runtime=await maria.createConnection({host:'127.0.0.1',port:3306,user:'fixlink_runtime',password:input.runtimePassword,database:'dich_vu_sua_chua',connectTimeout:4000});await identity(runtime);await runtime.query('SELECT COUNT(*) FROM users');
 const grants=await root.query("SELECT PRIVILEGE_TYPE AS permission FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE=? AND TABLE_SCHEMA='dich_vu_sua_chua' ORDER BY PRIVILEGE_TYPE",["'fixlink_runtime'@'127.0.0.1'"]);
 check(grants.map(g=>g.permission).join(',')==='DELETE,INSERT,SELECT,UPDATE','RUNTIME_PRIVILEGES_MISMATCH');
 Object.assign(result,{success:true,stage:'RECOVERED_MAIN_SQL_VERIFIED',tablesVerified:39,indexesVerified:142,foreignKeysVerified:62,systemTablesReadable:system.length,rootAuthenticated:true,runtimeAuthenticated:true});
}catch(e){result.code=/^[A-Z_]+$/.test(e.message)?e.message:'MAIN_VERIFICATION_STOP';if(e.errno)result.databaseErrorNumber=e.errno;process.exitCode=1}
finally{if(input){input.rootPassword='';input.runtimePassword=''}await root?.end().catch(()=>{});await runtime?.end().catch(()=>{});
 const file=active.run+'/sql-verification-'+Date.now()+'.json';fs.writeFileSync(file,json(result),{flag:'wx'});console.log('Audit: '+file);console.log(json(result));}
