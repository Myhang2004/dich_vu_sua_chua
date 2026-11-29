import {AppError} from '../../shared/errors/app-error.js';

export interface SandboxPolicy {
  NODE_ENV:string;DATABASE_URL:string;PAYPAL_MODE:string;
  PAYMENT_FOUNDATION_ENABLED:boolean;PAYPAL_SANDBOX_ENABLED:boolean;
  VOUCHER_REWARDS_ENABLED:boolean;PAYMENT_MAIN_SANDBOX_ENABLED:boolean;
}
export type SandboxTarget='TEST_3308'|'MAIN_3306';
// Explicit local allowlist. Opting in to the main app never enables live payments.
export function sandboxPaymentTarget(databaseUrl:string,nodeEnvironment:string,allowMain=false):SandboxTarget|null {
  if(!['development','test'].includes(nodeEnvironment))return null;
  try{
    const url=new URL(databaseUrl);
    if(url.protocol!=='mysql:'||url.search||url.hash)return null;
    if(url.hostname==='127.0.0.1'&&url.port==='3308'&&url.pathname==='/fixlink_payment_test')return 'TEST_3308';
    if(allowMain&&['localhost','127.0.0.1'].includes(url.hostname)&&(url.port||'3306')==='3306'&&url.pathname==='/dich_vu_sua_chua')return 'MAIN_3306';
  }catch{/* Credentials/connection strings must never appear in errors. */}
  return null;
}
export function assertSandboxPolicy(config:SandboxPolicy){
  const any=config.PAYMENT_FOUNDATION_ENABLED||config.PAYPAL_SANDBOX_ENABLED||config.VOUCHER_REWARDS_ENABLED;
  if(!any)return;
  if(config.PAYPAL_MODE!=='sandbox'||!config.PAYMENT_FOUNDATION_ENABLED||!sandboxPaymentTarget(config.DATABASE_URL,config.NODE_ENV,config.PAYMENT_MAIN_SANDBOX_ENABLED))throw new AppError(503,'PAYMENT_SANDBOX_POLICY_INVALID','Cấu hình thanh toán Sandbox chưa được phép cho database này. Cần bật nền tảng và xác nhận riêng khi dùng database chính.');
}
// This is a session initializer on each NEW application-pool connection only.
// It preserves existing modes and NEVER issues SET GLOBAL or edits my.ini.
export const PAYMENT_STRICT_SESSION_SQL="SET SESSION sql_mode = IF(FIND_IN_SET('STRICT_TRANS_TABLES', @@SESSION.sql_mode) OR FIND_IN_SET('STRICT_ALL_TABLES', @@SESSION.sql_mode), @@SESSION.sql_mode, CONCAT_WS(',', NULLIF(@@SESSION.sql_mode, ''), 'STRICT_TRANS_TABLES'))";
export function paymentSessionOptions(config:SandboxPolicy):{initSql?:string}{
  assertSandboxPolicy(config);
  return config.PAYMENT_FOUNDATION_ENABLED?{initSql:PAYMENT_STRICT_SESSION_SQL}:{};
}
