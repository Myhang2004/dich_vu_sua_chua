import {env} from '../../config/env.js';
import {voucherTestEnvironmentEnabled} from './review-voucher.service.js';
export function voucherRewardsEnabled(){
  return voucherTestEnvironmentEnabled(env.VOUCHER_REWARDS_ENABLED&&env.PAYMENT_FOUNDATION_ENABLED,env.NODE_ENV,env.DATABASE_URL,env.PAYMENT_MAIN_SANDBOX_ENABLED);
}
