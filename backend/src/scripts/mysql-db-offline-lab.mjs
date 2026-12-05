// Disposable, offline copy only. No SQL connections or main/3309 writes.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const backup='D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';
const originalCopy='D:/DATN/.cache/mysql-recovery-clone/1796365849271_60d5cab005';
const run=`D:/DATN/.cache/aria-lab/${randomBytes(6).toString('hex')}`;
const base='D:/DATN/.cache/mariadb-payment-3308/server';
const report={success:false,stage:'PREFLIGHT',run,port:3310,mainWritten:false,backupWritten:false,recovery3309Written:false,sqlExecuted:false,repairRun:false};
const check=(v,c)=>{if(!v)throw Error(c)};
async function hash(p){const h=createHash('sha256');for await(const b of fs.createReadStream(p))h.update(b);return h.digest('hex')}
const unchanged={};
try{
  check(!fs.existsSync(run),'TARGET_EXISTS');
  const closed=await new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port:3310});s.setTimeout(1000);s.once('connect',()=>{s.destroy();resolve(false)});s.once('error',e=>resolve(e.code==='ECONNREFUSED'));s.once('timeout',()=>{s.destroy();resolve(false)})});
  check(closed,'LAB_PORT_NOT_FREE');
  const m=JSON.parse(fs.readFileSync(backup+'/manifest.json','utf8'));check(m.files.length===294,'BACKUP_MANIFEST_CHANGED');
  check(fs.statfsSync('D:/',{bigint:true}).bavail*fs.statfsSync('D:/',{bigint:true}).bsize>2n*1024n**3n,'INSUFFICIENT_SPACE');
  for(const name of ['db.frm','db.MAI','db.MAD'])unchanged[name]=await hash(originalCopy+'/data/mysql/'+name);
  fs.mkdirSync(run+'/data',{recursive:true});fs.mkdirSync(run+'/tmp');fs.mkdirSync(run+'/quarantine');
  let maxSource=0,maxDestination=0;
  for(const f of m.files){check(!path.isAbsolute(f.relative)&&!f.relative.split(/[\\/]/).includes('..'),'UNSAFE_PATH');
    const source=path.join(backup,'data',f.relative),target=path.join(run,'data',f.relative);
    check(await hash(source)===f.sha256,'BACKUP_HASH_MISMATCH');fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
    check(await hash(target)===f.sha256,'COPY_HASH_MISMATCH');maxSource=Math.max(maxSource,source.length);maxDestination=Math.max(maxDestination,target.length);
  }
  fs.renameSync(run+'/data/multi-master.info',run+'/quarantine/multi-master.info');
  fs.writeFileSync(run+'/my.ini',`[mysqld]\nbasedir="${base}"\ndatadir="${run}/data"\nport=3310\nbind-address=127.0.0.1\ntmpdir="${run}/tmp"\npid-file="${run}/lab.pid"\nlog-error="${run}/lab-error.log"\naria-log-dir-path="${run}/data"\ninnodb-data-home-dir="${run}/data"\ninnodb-log-group-home-dir="${run}/data"\ninnodb-data-file-path=ibdata1:10M:autoextend\ninnodb-log-file-size=5M\ninnodb-buffer-pool-size=32M\nskip-slave-start\nskip-log-bin\nevent-scheduler=OFF\nread-only=ON\nmax-connections=5\n`,{flag:'wx'});
  const before={};for(const name of ['db.frm','db.MAI','db.MAD'])before[name]=await hash(run+'/data/mysql/'+name);
  report.stage='OFFLINE_READ_ONLY_CHECK';
  const r=spawnSync(base+'/bin/aria_chk.exe',['--no-defaults','--check','--read-only','--skip-update-state','--ignore-control-file',`--datadir=${run}/data`,`--tmpdir=${run}/tmp`,run+'/data/mysql/db.MAI'],{cwd:run,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:1024*1024});
  fs.writeFileSync(run+'/aria-check.txt',(r.stdout||'')+'\n'+(r.stderr||''),{flag:'wx'});
  check(!r.error,'ARIA_TOOL_FAILED');report.ariaCheckExitCode=r.status;
  for(const name of Object.keys(before))check(await hash(run+'/data/mysql/'+name)===before[name],'READ_ONLY_CHECK_MODIFIED_FILE');
  for(const name of Object.keys(unchanged))check(await hash(originalCopy+'/data/mysql/'+name)===unchanged[name],'RECOVERY_COPY_CHANGED');
  for(const f of m.files)check(await hash(path.join(backup,'data',f.relative))===f.sha256,'BACKUP_CHANGED');
  Object.assign(report,{success:true,stage:'DIAGNOSIS_RECORDED',filesCopiedAndVerified:294,backupReverified:true,recovery3309DbFilesUnchanged:true,offlineCheckFilesUnchanged:true,maxSourcePathLength:maxSource,maxLabPathLength:maxDestination});
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'OFFLINE_LAB_FAILED';process.exitCode=1}
finally{fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/result.json',JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report,null,2))}
