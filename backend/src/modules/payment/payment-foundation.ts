import {Prisma} from '../../generated/prisma/client.js';
import {prisma} from '../../config/database.js';
import {env} from '../../config/env.js';
import {createPaymentFoundation} from './payment-foundation.service.js';

// Internal entry point only; intentionally not mounted on Express in phase 1.
export const paymentFoundation = createPaymentFoundation({
  enabled: () => env.PAYMENT_FOUNDATION_ENABLED,
  nodeEnvironment: () => env.NODE_ENV,
  transaction: async fn => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await prisma.$transaction(fn, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 5000, timeout: 5000,
        });
      } catch (error) {
        // Retry only database write conflicts. The callback has no external effects.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 2) continue;
        throw error;
      }
    }
  },
});
