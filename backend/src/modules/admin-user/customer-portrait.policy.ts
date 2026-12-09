import { AppError } from '../../shared/errors/app-error.js';

export function assertCustomerPortraitAccess(actor: {userId: string; role: string}, owner: string) {
  if (actor.role !== 'ADMIN' && !(actor.role === 'CUSTOMER' && actor.userId === owner)) {
    throw new AppError(403, 'FORBIDDEN', 'Không được truy cập ảnh khách hàng này');
  }
}
