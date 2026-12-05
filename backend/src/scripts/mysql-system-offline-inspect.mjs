// Offline inspection on a NEW copy of system-table files only. No SQL and no repair.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const backup='D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';
const run='D:/DATN/.cache/aria-inspect/'+randomBytes(6).toString('hex');
const report={success:false,run,offline:true,sqlExecuted:false,repairRun:false,mainWritten:false,backupWritten:false,otherInstancesWritten:false,tables:[]};
const check=(v,c)=>{if(!v)throw Error(c)};
async function hash(p){const h=createHash('sha256');for await(const b of fs.createReadStream(p))h.update(b);return h.digest('hex')}
try{
  const manifest=JSON.parse(fs.readFileSync(backup+'/manifest.json','utf8'));
  check(manifest.files.length===294&&!fs.existsSync(run),'PREFLIGHT_FAILED');
  const files=manifest.files.filter(f=>/^mysql\/[A-Za-z0-9_]+\.(frm|MAI|MAD)$/.test(f.relative)||f.relative==='aria_log_control');
  check(files.filter(f=>f.relative.endsWith('.MAI')).length===24,'SYSTEM_TABLE_SET_CHANGED');
  fs.mkdirSync(run+'/mysql',{recursive:true});fs.mkdirSync(run+'/tmp');
  for(const f of files){const source=path.join(backup,'data',f.relative),target=path.join(run,f.relative);
    check(await hash(source)===f.sha256,'BACKUP_HASH_CHANGED');fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);check(await hash(target)===f.sha256,'COPY_HASH_DIFFERENCE');}
  for(const f of files.filter(f=>f.relative.endsWith('.MAI'))){
    const name=path.basename(f.relative,'.MAI');
    const r=spawnSync('D:/DATN/.cache/mariadb-payment-3308/server/bin/aria_chk.exe',[
      '--no-defaults','--check','--read-only','--skip-update-state','--require-control-file',
      '--datadir='+run,'--tmpdir='+run+'/tmp',path.join(run,f.relative)],
      {cwd:run,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:1048576});
    const text=(r.stdout||'')+'\n'+(r.stderr||'');fs.writeFileSync(run+'/'+name+'-check.txt',text,{flag:'wx'});
    check(!r.error,'OFFLINE_TOOL_FAILED');
    report.tables.push({table:name,exitCode:r.status,headerRecords:text.match(/Data records:\s*(\d+)/)?.[1]??null,
      errorNumbers:[...new Set([...text.matchAll(/Got error:\s*(\d+)/g)].map(m=>Number(m[1])))],
      wrongIndexPage:/Wrong base information on indexpage/.test(text),wrongCrc:/Wrong CRC|wrong checksum/i.test(text),
      corrupted:/is corrupted/.test(text)});
  }
  for(const f of files)check(await hash(path.join(run,f.relative))===f.sha256,'READ_ONLY_INSPECTION_CHANGED_FILE');
  for(const f of manifest.files)check(await hash(path.join(backup,'data',f.relative))===f.sha256,'BACKUP_CHANGED');
  Object.assign(report,{success:true,filesCopiedAndVerified:files.length,backupFilesReverified:294,offlineCopiedFilesUnchanged:true});
}catch(e){report.code=/^[A-Z][A-Z0-9_]+$/.test(e.message)?e.message:'OFFLINE_INSPECTION_FAILED';process.exitCode=1}
finally{fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/result.json',JSON.stringify(report,null,2),{flag:'wx'});
 const {tables,...summary}=report;summary.tablesChecked=tables.length;summary.tablesNotPassing=tables.filter(t=>t.exitCode!==0);console.log(JSON.stringify(summary,null,2));}
