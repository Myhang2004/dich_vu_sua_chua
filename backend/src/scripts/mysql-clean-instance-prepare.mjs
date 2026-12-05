// Creates one NEW clean, offline instance. Never copies any old data or mysql tables.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const source='D:/DATN/.cache/mariadb-payment-3308/server';
const exported='D:/DATN/.cache/mysql-clean-recovery/export-1796370122232_3c73f164ec';
const id=randomBytes(6).toString('hex');
const root='D:/DATN/.cache/mysql-clean-recovery/clean-'+id;
const pipe='FixLinkClean_'+id;
const report={success:false,stage:'PREFLIGHT',root,port:3311,pipe,mainWritten:false,existingInstancesWritten:false,
  systemTablesCopied:false,serviceRegistered:false,sourceCodeChanged:false,migrationsRun:false,seedRun:false,serverStarted:false};
const check=(v,c)=>{if(!v)throw Error(c)};
async function hash(p){const h=createHash('sha256');for await(const b of fs.createReadStream(p))h.update(b);return h.digest('hex')}
async function free(){return new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port:3311});s.setTimeout(1000);s.once('connect',()=>{s.destroy();resolve(false)});s.once('error',e=>resolve(e.code==='ECONNREFUSED'));s.once('timeout',()=>{s.destroy();resolve(false)})})}
try{
  check(await free()&&!fs.existsSync(root),'TARGET_NOT_NEW_OR_PORT_BUSY');
  const audit=JSON.parse(fs.readFileSync(exported+'/result.json','utf8'));
  check(audit.success&&audit.tablesVerified===39&&audit.sourcePort===3309,'EXPORT_NOT_VERIFIED');
  check(await hash(exported+'/dich_vu_sua_chua.sql')===audit.backupSha256,'SQL_BACKUP_HASH_CHANGED');
  const disk=fs.statfsSync('D:/',{bigint:true});check(disk.bavail*disk.bsize>3n*1024n**3n,'INSUFFICIENT_SPACE');
  fs.mkdirSync(root+'/server',{recursive:true});fs.mkdirSync(root+'/tmp');
  const manifest=[];
  for(const sub of ['bin','share']){
    const copy=(src,dst,relative)=>{const stat=fs.lstatSync(src);check(!stat.isSymbolicLink(),'BINARY_LINK_REQUIRES_REVIEW');
      if(stat.isDirectory()){fs.mkdirSync(dst,{recursive:true});for(const n of fs.readdirSync(src))copy(path.join(src,n),path.join(dst,n),path.posix.join(relative,n));}
      else{check(stat.isFile(),'NON_FILE_BINARY');if(/\.(ini|cnf)$/i.test(src))return;fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);manifest.push({source:src,destination:dst,relative});}};
    copy(source+'/'+sub,root+'/server/'+sub,sub);
  }
  for(const f of manifest)check(await hash(f.source)===await hash(f.destination),'BINARY_COPY_MISMATCH');
  const version=spawnSync(root+'/server/bin/mysqld.exe',['--no-defaults','--version'],{cwd:root,encoding:'utf8',windowsHide:true});
  check(version.status===0&&/10\.4\.32-MariaDB/.test(version.stdout),'WRONG_BINARY_VERSION');
  report.stage='INITIALIZE_NEW_SYSTEM_TABLES';check(!fs.existsSync(root+'/data')&&await free(),'INITIALIZATION_TARGET_CHANGED');
  const init=spawnSync(root+'/server/bin/mysql_install_db.exe',['--datadir='+root+'/data','--port=3311','--skip-networking','--socket='+pipe],
    {cwd:root,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:1048576});
  fs.writeFileSync(root+'/initialize.log',(init.stdout||'')+'\n'+(init.stderr||''),{flag:'wx'});
  report.initializeExitCode=init.status;check(!init.error&&init.status===0,'INITIALIZATION_FAILED_STOP');
  check(fs.existsSync(root+'/data/mysql/global_priv.MAI'),'NEW_SYSTEM_TABLES_MISSING');
  const common=`[mysqld]\nbasedir="${root}/server"\ndatadir="${root}/data"\nport=3311\nbind-address=127.0.0.1\n`+
    `tmpdir="${root}/tmp"\npid-file="${root}/server.pid"\naria-log-dir-path="${root}/data"\n`+
    `innodb-data-home-dir="${root}/data"\ninnodb-log-group-home-dir="${root}/data"\ninnodb-buffer-pool-size=64M\n`+
    `character-set-server=utf8mb4\ncollation-server=utf8mb4_unicode_ci\nskip-slave-start\nskip-log-bin\nevent-scheduler=OFF\nmax-connections=20\n`;
  fs.writeFileSync(root+'/pipe.ini',common+`skip-networking\nnamed-pipe\nsocket=${pipe}\n`,{flag:'wx'});
  fs.writeFileSync(root+'/tcp.ini',common,{flag:'wx'});
  fs.writeFileSync(root+'/binary-manifest.json',JSON.stringify(manifest.map(f=>({relative:f.relative})),null,2),{flag:'wx'});
  check(await free(),'UNEXPECTED_TCP_LISTENER');
  Object.assign(report,{success:true,stage:'CLEAN_OFFLINE_INSTANCE_PREPARED',binaryFilesVerified:manifest.length,
    sqlBackupVerified:true,exportDirectory:exported,rootPasswordConfigured:false,businessDatabaseRestored:false,
    nextStep:'Secure root through unique named pipe BEFORE enabling TCP or importing business data.'});
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'CLEAN_INSTANCE_PREPARE_FAILED';process.exitCode=1}
finally{fs.mkdirSync(root,{recursive:true});fs.writeFileSync(root+'/prepare-result.json',JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report,null,2))}
