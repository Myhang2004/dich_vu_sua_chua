// Offline preparation only. No SQL connections, .env reads, service changes or XAMPP writes.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {createHash,randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const source='D:/DATN/.cache/mysql-clean-recovery/clean-2eb48593765e';
const base='D:/DATN/.cache/xampp-main-integration';
const target='D:/FixLinkData/mariadb-main';
const run=base+'/prepare-'+Date.now()+'_'+randomBytes(4).toString('hex');
const check=(v,c)=>{if(!v)throw Error(c)};
const sha=v=>createHash('sha256').update(v).digest('hex');
const report={success:false,stage:'PREFLIGHT',run,target,sqlConnected:false,xamppChanged:false,serviceInstalled:false,envRead:false};
async function hash(file){const h=createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex')}
async function inventory(dir){const result={};async function walk(p){for(const entry of fs.readdirSync(p,{withFileTypes:true})){
  const file=path.join(p,entry.name);check(!entry.isSymbolicLink(),'SYMLINK_REQUIRES_REVIEW');
  if(entry.isDirectory())await walk(file);else if(entry.isFile())result[path.relative(dir,file).replaceAll('\\','/')]=await hash(file);
}}await walk(dir);return result}
try{
  check(!fs.existsSync(base+'/active.json')&&!fs.existsSync(target),'TARGET_OR_PREPARATION_EXISTS');
  const audit=JSON.parse(fs.readFileSync(source+'/restore-resume-result.json','utf8'));
  check(audit.success&&audit.restartChecksPassed===2&&audit.serverRunning===false&&audit.tablesVerified===39&&audit.indexCount==='142'&&audit.foreignKeyCount==='62','CLEAN_RESTORE_NOT_VERIFIED');
  const listeners=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(l=>/^\s*TCP\s+\S+:(3306|3311|3000)\s+\S+\s+LISTENING\s/.test(l));
  check(listeners.length===0&&!fs.existsSync(source+'/server.pid'),'MAIN_OR_CLEAN_INSTANCE_NOT_STOPPED');
  const disk=fs.statfsSync('D:/',{bigint:true});check(disk.bavail*disk.bsize>2n*1024n**3n,'INSUFFICIENT_DISK_SPACE');
  check(await hash('C:/xampp/mysql/bin/mysqld.exe')===await hash(source+'/server/bin/mysqld.exe'),'BINARY_VERSION_MISMATCH');
  const svc=execFileSync('sc.exe',['query','FixLinkMariaDBMain'],{encoding:'utf8',windowsHide:true});
  throw Error('SERVICE_ALREADY_EXISTS');
}catch(e){
  // sc.exe 1060 is the one expected preflight failure; every other error stops.
  if(e.status!==1060){report.code=/^[A-Z_]+$/.test(e.message)?e.message:'PREPARE_PREFLIGHT_FAILED';process.exitCode=1;}
}
if(!process.exitCode){try{
  fs.mkdirSync(run,{recursive:true});fs.mkdirSync(run+'/config-backup');fs.mkdirSync(run+'/source-backup');fs.mkdirSync(run+'/drafts');
  report.stage='PRESERVE_ORIGINALS';
  const backups={};for(const [key,file] of Object.entries({mysql:'C:/xampp/mysql/bin/my.ini',phpmyadmin:'C:/xampp/phpMyAdmin/config.inc.php',control:'C:/xampp/xampp-control.ini'})){
    const bytes=fs.readFileSync(file);fs.writeFileSync(run+'/config-backup/'+key,bytes,{flag:'wx'});backups[key]={path:file,sha256:sha(bytes)};
  }
  const sourceFiles=['backend/src/modules/payment/payment-readiness.ts','backend/src/modules/payment/payment-readiness.test.ts',
    'backend/src/modules/auth/otp-readiness.ts','backend/src/modules/auth/otp-readiness.test.ts'];
  for(const file of sourceFiles){const dst=run+'/source-backup/'+file;fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync('D:/DATN/'+file,dst,fs.constants.COPYFILE_EXCL)}
  const oldMain=await inventory('C:/xampp/mysql/data');fs.writeFileSync(run+'/old-main-files.json',JSON.stringify(oldMain,null,2),{flag:'wx'});
  const cleanBefore=await inventory(source+'/data');fs.writeFileSync(run+'/clean-source-files.json',JSON.stringify(cleanBefore,null,2),{flag:'wx'});
  const cold='D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';
  const manifest=JSON.parse(fs.readFileSync(cold+'/manifest.json','utf8'));check(manifest.files.length===294,'COLD_MANIFEST_MISMATCH');
  for(const f of manifest.files)check(await hash(path.join(cold,'data',f.relative))===f.sha256,'ORIGINAL_BACKUP_CHANGED');
  report.stage='COPY_CLEAN_OFFLINE_DATA';check(!fs.existsSync(target),'TARGET_EXISTS');
  if(fs.existsSync('D:/FixLinkData'))check(!fs.lstatSync('D:/FixLinkData').isSymbolicLink(),'TARGET_PARENT_LINK');
  fs.mkdirSync(target,{recursive:true});fs.mkdirSync(target+'/tmp');
  fs.cpSync(source+'/data',target+'/data',{recursive:true,force:false,errorOnExist:true});
  const copied=await inventory(target+'/data');check(JSON.stringify(copied)===JSON.stringify(cleanBefore),'DATA_COPY_HASH_MISMATCH');
  check(JSON.stringify(await inventory(source+'/data'))===JSON.stringify(cleanBefore),'CLEAN_SOURCE_CHANGED');
  const config=`[client]\nhost=127.0.0.1\nport=3306\nprotocol=tcp\ndefault-character-set=utf8mb4\n\n[mysqld]\nbasedir="C:/xampp/mysql"\ndatadir="${target}/data"\nport=3306\nbind-address=127.0.0.1\ntmpdir="${target}/tmp"\npid-file="${target}/mariadb-main.pid"\nlog-error="${target}/mariadb-main-error.log"\naria-log-dir-path="${target}/data"\ninnodb-data-home-dir="${target}/data"\ninnodb-log-group-home-dir="${target}/data"\ninnodb-data-file-path=ibdata1:12M:autoextend\ninnodb-buffer-pool-size=64M\ncharacter-set-server=utf8mb4\ncollation-server=utf8mb4_unicode_ci\nskip-slave-start\nskip-log-bin\nevent-scheduler=OFF\nmax-connections=50\nmax-allowed-packet=16M\ngeneral-log=OFF\nslow-query-log=OFF\n`;
  fs.writeFileSync(run+'/drafts/my.ini',config,{flag:'wx'});
  const php=`<?php\n/* Local FixLink administration. Root password is entered interactively, never stored here. */\n$cfg['blowfish_secret'] = '${randomBytes(16).toString('hex')}';\n$i = 1;\n$cfg['Servers'][$i]['auth_type'] = 'cookie';\n$cfg['Servers'][$i]['host'] = '127.0.0.1';\n$cfg['Servers'][$i]['port'] = '3306';\n$cfg['Servers'][$i]['connect_type'] = 'tcp';\n$cfg['Servers'][$i]['AllowNoPassword'] = false;\n$cfg['UploadDir'] = '';\n$cfg['SaveDir'] = '';\n`;
  fs.writeFileSync(run+'/drafts/config.inc.php',php,{flag:'wx'});
  let section='';let changed=0;const control=fs.readFileSync(backups.control.path,'utf8').split(/\r?\n/).map(l=>{
    const m=l.match(/^\[([^\]]+)\]/);if(m)section=m[1];if(section==='ServiceNames'&&/^MySQL=/.test(l)){changed++;return 'MySQL=FixLinkMariaDBMain'}return l;
  }).join('\r\n');check(changed===1,'CONTROL_SERVICE_CONFIG_AMBIGUOUS');
  fs.writeFileSync(run+'/drafts/xampp-control.ini',control,{flag:'wx'});
  const drafts={};for(const file of ['my.ini','config.inc.php','xampp-control.ini'])drafts[file]=await hash(run+'/drafts/'+file);
  const syntax=execFileSync('C:/xampp/php/php.exe',['-n','-l',run+'/drafts/config.inc.php'],{encoding:'utf8',windowsHide:true});check(/No syntax errors detected/.test(syntax),'PHP_CONFIG_INVALID');
  check(JSON.stringify(await inventory('C:/xampp/mysql/data'))===JSON.stringify(oldMain),'OLD_MAIN_CHANGED');
  Object.assign(report,{success:true,stage:'OFFLINE_DATA_AND_CONFIG_PREPARED',filesCopied:Object.keys(copied).length,
    oldMainUnchanged:true,clean3311Unchanged:true,coldBackupFilesVerified:294,backups,drafts,serviceName:'FixLinkMariaDBMain'});
  fs.writeFileSync(base+'/active.json',JSON.stringify({run,target},null,2),{flag:'wx'});
}catch(e){report.code=/^[A-Z_]+$/.test(e.message)?e.message:'PREPARE_STOP';process.exitCode=1}}
fs.mkdirSync(run,{recursive:true});fs.writeFileSync(run+'/prepare-result.json',JSON.stringify(report,null,2),{flag:'wx'});
console.log(JSON.stringify({success:report.success,stage:report.stage,code:report.code,run,target,filesCopied:report.filesCopied,oldMainUnchanged:report.oldMainUnchanged,clean3311Unchanged:report.clean3311Unchanged,xamppChanged:false,serviceInstalled:false},null,2));
