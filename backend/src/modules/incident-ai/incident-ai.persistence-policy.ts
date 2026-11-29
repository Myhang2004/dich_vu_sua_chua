import {AppError} from '../../shared/errors/app-error.js';
export interface IncidentStorageOptions {mainEnabled?:boolean;mainDataDirectory?:string}
export const normalizeIncidentDirectory=(value:string)=>value.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase();
export function incidentMainDirectory(options:IncidentStorageOptions){
 const dir=normalizeIncidentDirectory(options.mainDataDirectory??'');
 return /^[a-z]:\//.test(dir)&&!dir.split('/').includes('..')&&!dir.startsWith('d:/datn/.cache/')?dir:null;
}
export function assertIncidentPersistenceTarget(databaseUrl:string,nodeEnvironment:string,options:IncidentStorageOptions={}){
 let valid=false;
 try{const url=new URL(databaseUrl);const test=url.hostname==='127.0.0.1'&&url.port==='3308'&&(url.pathname==='/fixlink_payment_test'||/^\/fixlink_ai_storage_\d{17}_[a-f0-9]{8}$/.test(url.pathname));const main=options.mainEnabled===true&&Boolean(incidentMainDirectory(options))&&['127.0.0.1','localhost'].includes(url.hostname)&&url.port==='3306'&&url.pathname==='/dich_vu_sua_chua';valid=['development','test'].includes(nodeEnvironment)&&url.protocol==='mysql:'&&!url.search&&!url.hash&&(test||main);}catch{}
 if(!valid)throw new AppError(503,'AI_STORAGE_TARGET_DISABLED','Lưu trữ AI chỉ được phép trên database test 3308 đã duyệt.');
}
