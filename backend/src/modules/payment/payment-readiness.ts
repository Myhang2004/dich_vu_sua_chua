import type {Prisma} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {assertSandboxPolicy,sandboxPaymentTarget,type SandboxPolicy} from './sandbox-payment-policy.js';
import {isApprovedMainDatabaseDirectory} from '../../shared/main-database-directory.js';
export const PAYMENT_MIGRATION_CHECKSUMS={
  '20261116090000_payment_foundation':'75cf0e586f711b3975c0f522bfab29f4886ab587e2c85ab6000926d836ac5b69',
  '20261116160000_review_voucher':'cc6c4a3179b0c3455e52c94d60baeec937a7dd14e1c710eda450772430a498c7',
} as const;
export const PAYMENT_TABLES=['payment_transactions','payment_transaction_events','payment_webhook_events','review_vouchers','voucher_redemptions'];
type Reader=Pick<Prisma.TransactionClient,'$queryRaw'>;
const fail=(code:string):never=>{throw new AppError(503,code,'Database thanh toán chưa sẵn sàng. Không bật chức năng hoặc chạy migration tự động; cần kiểm tra cấu hình và báo cáo chuẩn bị.');};
// Read-only startup check. Disabled deployments do not query the new tables.
export async function assertPaymentDatabaseReady(reader:Reader,config:SandboxPolicy){
  assertSandboxPolicy(config);
  if(!config.PAYMENT_FOUNDATION_ENABLED)return {enabled:false};
  const target=sandboxPaymentTarget(config.DATABASE_URL,config.NODE_ENV,config.PAYMENT_MAIN_SANDBOX_ENABLED)!;
  const [identity]=await reader.$queryRaw<Array<{db:string;port:bigint;datadir:string;version:string;sqlMode:string}>>`SELECT DATABASE() AS db,@@port AS port,@@datadir AS datadir,VERSION() AS version,@@SESSION.sql_mode AS sqlMode`;
  const expected=target==='MAIN_3306'?{db:'dich_vu_sua_chua',port:3306,dir:'c:/xampp/mysql/data'}:{db:'fixlink_payment_test',port:3308,dir:'d:/datn/.cache/mariadb-payment-3308/data'};
  if(!identity)return fail('PAYMENT_DATABASE_IDENTITY_MISMATCH');
  const directoryMatches=target==='MAIN_3306'?isApprovedMainDatabaseDirectory(identity.datadir):identity.datadir.replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()===expected.dir;
  if(identity.db!==expected.db||Number(identity.port)!==expected.port||!directoryMatches||!identity.version.startsWith('10.4.32-MariaDB'))fail('PAYMENT_DATABASE_IDENTITY_MISMATCH');
  if(!identity.sqlMode.split(',').some(mode=>['STRICT_TRANS_TABLES','STRICT_ALL_TABLES'].includes(mode)))fail('PAYMENT_STRICT_SESSION_REQUIRED');
  const migrations=await reader.$queryRaw<Array<{migration_name:string;checksum:string;finished_at:Date|null;rolled_back_at:Date|null;applied_steps_count:number}>>`SELECT migration_name,checksum,finished_at,rolled_back_at,applied_steps_count FROM _prisma_migrations WHERE migration_name IN ('20261116090000_payment_foundation','20261116160000_review_voucher')`;
  // Voucher migration is required only if voucher issuance/checkout is enabled.
  const required=config.VOUCHER_REWARDS_ENABLED?Object.entries(PAYMENT_MIGRATION_CHECKSUMS):Object.entries(PAYMENT_MIGRATION_CHECKSUMS).slice(0,1);
  for(const [name,checksum] of required)if(!migrations.some(m=>m.migration_name===name&&m.checksum===checksum&&m.finished_at&&!m.rolled_back_at&&Number(m.applied_steps_count)===1))fail('PAYMENT_MIGRATION_NOT_READY');
  const tables=await reader.$queryRaw<Array<{TABLE_NAME:string;ENGINE:string;TABLE_COLLATION:string}>>`SELECT TABLE_NAME,ENGINE,TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA=${expected.db} AND TABLE_NAME IN ('payment_transactions','payment_transaction_events','payment_webhook_events','review_vouchers','voucher_redemptions')`;
  const neededTables=config.VOUCHER_REWARDS_ENABLED?PAYMENT_TABLES:PAYMENT_TABLES.slice(0,3);
  for(const name of neededTables)if(!tables.some(t=>t.TABLE_NAME===name&&t.ENGINE==='InnoDB'&&t.TABLE_COLLATION==='utf8mb4_unicode_ci'))fail('PAYMENT_TABLES_NOT_READY');
  const indexes=await reader.$queryRaw<Array<{INDEX_NAME:string;NON_UNIQUE:number}>>`SELECT INDEX_NAME,NON_UNIQUE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=${expected.db} AND TABLE_NAME IN ('payment_transactions','payment_transaction_events','payment_webhook_events','review_vouchers','voucher_redemptions')`;
  const unique=['pay_create_key_uq','pay_capture_key_uq','pay_active_key_uq','pay_order_uq','pay_capture_uq','pay_event_dedupe_uq','pay_webhook_event_uq',...(config.VOUCHER_REWARDS_ENABLED?['voucher_code_uq','voucher_review_uq','voucher_active_uq','voucher_payment_uq','voucher_paypal_uq']:[])];
  if(unique.some(name=>!indexes.some(i=>i.INDEX_NAME===name&&Number(i.NON_UNIQUE)===0)))fail('PAYMENT_UNIQUE_CONSTRAINT_MISSING');
  return {enabled:true,target,tablesVerified:neededTables.length};
}
