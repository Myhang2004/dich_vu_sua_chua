import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const active=JSON.parse(fs.readFileSync('D:/DATN/.cache/xampp-main-integration/active.json','utf8'));
const check=(v,c)=>{if(!v)throw Error(c)};
async function hash(file){const h=createHash('sha256');for await(const b of fs.createReadStream(file))h.update(b);return h.digest('hex')}
async function verify(dir,expected){let count=0;async function walk(p){for(const e of fs.readdirSync(p,{withFileTypes:true})){
  const f=path.join(p,e.name);check(!e.isSymbolicLink(),'UNEXPECTED_LINK');if(e.isDirectory())await walk(f);else{
    const relative=path.relative(dir,f).replaceAll('\\','/');check(relative in expected&&await hash(f)===expected[relative],'PROTECTED_FILE_CHANGED');count++;
  }}}await walk(dir);check(count===Object.keys(expected).length,'PROTECTED_FILE_COUNT_CHANGED');return count}
try{
 check(active.target==='D:/FixLinkData/mariadb-main'&&/^D:\/DATN\/\.cache\/xampp-main-integration\/prepare-\d+_[a-f0-9]+$/.test(active.run),'PREPARATION_SCOPE_INVALID');
 const old=await verify('C:/xampp/mysql/data',JSON.parse(fs.readFileSync(active.run+'/old-main-files.json','utf8')));
 const clean=JSON.parse(fs.readFileSync(active.run+'/clean-source-files.json','utf8'));
 await verify('D:/DATN/.cache/mysql-clean-recovery/clean-2eb48593765e/data',clean);
 const cold='D:/DATN/.cache/mysql-main-cold-backup/1796365453193_ce2befa5d0';const manifest=JSON.parse(fs.readFileSync(cold+'/manifest.json','utf8'));
 check(manifest.files.length===294,'COLD_MANIFEST_CHANGED');for(const f of manifest.files){check(!path.isAbsolute(f.relative)&&!f.relative.split(/[\\/]/).includes('..'),'BAD_MANIFEST_PATH');check(await hash(path.join(cold,'data',f.relative))===f.sha256,'COLD_BACKUP_CHANGED')}
 if(process.argv.includes('--before-start'))await verify(active.target+'/data',clean);
 console.log(JSON.stringify({success:true,oldMainFilesVerified:old,clean3311Unchanged:true,coldBackupFilesVerified:294,sqlConnected:false}));
}catch(e){console.log(JSON.stringify({success:false,code:/^[A-Z_]+$/.test(e.message)?e.message:'INTEGRITY_CHECK_STOP'}));process.exitCode=1}
