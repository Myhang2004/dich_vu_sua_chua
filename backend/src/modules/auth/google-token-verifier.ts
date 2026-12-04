import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../shared/errors/app-error.js';

type TokenClient = { verifyIdToken(input: { idToken: string; audience: string }): Promise<{ getPayload(): unknown }> };
export function createGoogleTokenVerifier(clientId: string, client: TokenClient = new OAuth2Client({ transporterOptions: { timeout: 8000, retry: false } })) {
  return async (credential: string): Promise<unknown> => {
    if (!credential || credential.length > 8192 || credential.split('.').length !== 3) {
      throw new AppError(401, 'INVALID_GOOGLE_CREDENTIAL', 'Không thể xác minh đăng nhập Google.');
    }
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      const payload = ticket.getPayload();
      if (!payload) throw Error('MISSING_GOOGLE_PAYLOAD');
      return payload;
    } catch {
      // Never expose the SDK error, credential or Google response in logs/API.
      throw new AppError(401, 'INVALID_GOOGLE_CREDENTIAL', 'Không thể xác minh đăng nhập Google. Vui lòng thử lại.');
    }
  };
}
