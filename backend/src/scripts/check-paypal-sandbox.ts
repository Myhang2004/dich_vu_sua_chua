import {env} from '../config/env.js';

// Authenticate only: does not create orders, capture funds, or access our database.
if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET) {
  console.error('PayPal Sandbox: missing Client ID or Client Secret.');
  process.exitCode = 1;
} else {
  try {
    const response = await fetch('https://api-m.sandbox.paypal.com/v1/oauth2/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      console.error(`PayPal Sandbox authentication failed (HTTP ${response.status}). Check Sandbox credentials.`);
      process.exitCode = 1;
    } else {
      const result = await response.json() as {access_token?: string};
      if (!result.access_token) throw new Error('Missing token');
      console.log('PayPal Sandbox authentication OK. No order or payment was created.');
    }
  } catch {
    console.error('Could not verify PayPal Sandbox connection. Check network access and try again.');
    process.exitCode = 1;
  }
}
