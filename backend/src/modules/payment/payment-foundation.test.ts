import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Prisma, type PaymentPurpose, type PaymentTransaction, type ServiceRequest} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {assertNoPaypalConflict, createPaymentFoundation} from './payment-foundation.service.js';
import {activePaymentKey, assertSandboxAvailable, BLOCKING_PAYMENT_STATUSES, payableAmount, sandboxUsd} from './payment-rules.js';

// No config/database imports: tests never load .env or touch a database/network.
const decimal = (value: string|number) => new Prisma.Decimal(value);
const customer = {userId: '10', role: 'CUSTOMER' as const};
function request(purpose: PaymentPurpose = 'REPAIR'): ServiceRequest {
  return {
    id: 1n, customerId: 10n, isTestRequest: false,
    status: purpose === 'REPAIR' ? 'COMPLETED' : 'REPAIR_DECLINED',
    inspectionPaymentStatus: 'UNPAID', inspectionAmountDue: decimal(70000),
    repairPaymentStatus: 'UNPAID', repairAmountDue: decimal(320000),
  } as ServiceRequest;
}
const errorCode = (code: string) => (error: unknown) => error instanceof AppError && error.code === code;

// A serialized in-memory repository exercises the orchestration with transactional rollback.
// It does not claim to test MySQL row locks or unique indexes.
function harness(purpose: PaymentPurpose = 'REPAIR') {
  let current: ServiceRequest|null = request(purpose);
  let bank: {status: string}|null = null;
  let rows: PaymentTransaction[] = [];
  let events: unknown[] = [];
  let enabled = true, environment = 'test', failAudit = false;
  let queue = Promise.resolve();
  const calls: string[] = [];
  function matches(row: PaymentTransaction, query: {where: {serviceRequestId: bigint; purpose: PaymentPurpose}}) {
    return row.serviceRequestId === query.where.serviceRequestId && row.purpose === query.where.purpose &&
      (row.activePaymentKey !== null || BLOCKING_PAYMENT_STATUSES.some(status => status === row.status));
  }
  const tx = {
    $queryRaw: async () => {calls.push('lock');return [{id: 1n}];},
    serviceRequest: {findUnique: async () => {calls.push('request');return current;}},
    inspectionBankTransfer: {findUnique: async () => bank},
    paymentTransaction: {
      findFirst: async (query: Parameters<typeof matches>[1]) => rows.find(row => matches(row, query)) ?? null,
      create: async ({data}: {data: PaymentTransaction}) => {
        calls.push('create');
        assert.ok(!rows.some(row => row.activePaymentKey === data.activePaymentKey), 'active key unique');
        const value = {...data, paypalOrderId: null, paypalCaptureId: null};
        rows.push(value);return value;
      },
    },
    paymentTransactionEvent: {create: async ({data}: {data: unknown}) => {
      if (failAudit) throw new Error('Audit unavailable');
      events.push(data);return data;
    }},
  } as unknown as Prisma.TransactionClient;
  const foundation = createPaymentFoundation({
    enabled: () => enabled, nodeEnvironment: () => environment,
    transaction: async fn => {
      const previous = queue;
      let release!: () => void;
      queue = new Promise<void>(resolve => {release = resolve;});
      await previous;
      const priorRows = rows.slice(), priorEvents = events.slice();
      try {return await fn(tx);} catch (error) {rows = priorRows;events = priorEvents;throw error;} finally {release();}
    },
  });
  return {
    foundation, tx, calls,
    get current() {return current;}, set current(value) {current = value;},
    get rows() {return rows;}, get events() {return events;},
    bank: (status: string|null) => {bank = status ? {status} : null;},
    enabled: (value: boolean) => {enabled = value;}, environment: (value: string) => {environment = value;},
    failAudit: () => {failAudit = true;},
  };
}

for (const purpose of ['INSPECTION','REPAIR'] as const) {
  test(`${purpose}: amount comes from correct DB snapshot`, () => {
    assert.equal(payableAmount(request(purpose), purpose).toString(), purpose === 'REPAIR' ? '320000' : '70000');
  });
  test(`${purpose}: prepare stores snapshots and audit but does not mark request PAID`, async () => {
    const h = harness(purpose), before = {...h.current};
    const row = await h.foundation.prepare(1n, purpose, customer);
    assert.equal(row.environment, 'SANDBOX');assert.equal(row.status, 'PREPARED');assert.equal(row.provider, 'PAYPAL');
    assert.equal(row.amountUsd.toFixed(2), purpose === 'REPAIR' ? '12.80' : '2.80');
    assert.equal(row.exchangeRate.toString(), '25000');assert.equal(row.currency, 'USD');
    assert.notEqual(row.createRequestKey, row.captureRequestKey);
    assert.equal(row.paypalOrderId, null);assert.equal(row.paypalCaptureId, null);
    assert.equal(h.events.length, 1);assert.deepEqual(h.current, before);
    assert.deepEqual(h.calls.slice(0,2), ['lock','request']);
  });
  for (const status of ['PAID','NOT_REQUIRED',null]) {
    test(`${purpose}: reject ${status} payment`, () => {
      const r = request(purpose);
      if (purpose === 'REPAIR') r.repairPaymentStatus = status;else r.inspectionPaymentStatus = status;
      assert.throws(() => payableAmount(r, purpose), errorCode(status === 'PAID' ? 'ALREADY_PAID' : 'PAYMENT_NOT_DUE'));
    });
  }
  test(`${purpose}: wrong lifecycle cannot pay`, () => {
    assert.throws(() => payableAmount({...request(purpose),status:'AWAITING_CUSTOMER_CONFIRMATION'}, purpose), errorCode('PAYMENT_NOT_DUE'));
  });
}
for (const [vnd, usd] of [['320000','12.80'],['1','0.00'],['125','0.01'],['375','0.02'],['9999999999','400000.00']]) {
  test(`Decimal conversion ${vnd}`, () => {
    if (usd === '0.00') assert.throws(() => sandboxUsd(decimal(vnd!)), errorCode('USD_AMOUNT_TOO_SMALL'));
    else assert.equal(sandboxUsd(decimal(vnd!)).toFixed(2), usd);
  });
}
for (const amount of ['0','-1','1.5','10000000000','NaN','Infinity']) {
  test(`invalid VND ${amount}`, () => {
    assert.throws(() => sandboxUsd(decimal(amount)), errorCode('INVALID_VND_AMOUNT'));
    assert.throws(() => payableAmount({...request(),repairAmountDue:decimal(amount)},'REPAIR'), errorCode('INVALID_VND_AMOUNT'));
  });
}
test('missing amount, invalid purpose and retired test records rejected', () => {
  assert.throws(() => payableAmount({...request(),repairAmountDue:null},'REPAIR'), errorCode('INVALID_VND_AMOUNT'));
  assert.throws(() => payableAmount(request(),'OTHER' as PaymentPurpose), errorCode('INVALID_PAYMENT_PURPOSE'));
  assert.throws(() => payableAmount({...request(),isTestRequest:true},'REPAIR'), errorCode('SERVICE_REQUEST_NOT_FOUND'));
});
test('disabled foundation and production fail before transaction', async () => {
  const h = harness();h.enabled(false);
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer), errorCode('PAYMENT_FOUNDATION_DISABLED'));
  h.enabled(true);h.environment('production');
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer), errorCode('SANDBOX_DISABLED_IN_PRODUCTION'));
  assert.deepEqual(h.calls, []);
  assert.throws(() => assertSandboxAvailable(false,'production'), errorCode('SANDBOX_DISABLED_IN_PRODUCTION'));
});
test('non-customer roles cannot prepare', async () => {
  for (const role of ['ADMIN','TECHNICIAN'] as const) {
    const h = harness();await assert.rejects(h.foundation.prepare(1n,'REPAIR',{userId:'10',role}),errorCode('FORBIDDEN'));
    assert.equal(h.calls.length,0);
  }
});
test('foreign customer, missing and archived request rejected', async () => {
  const h = harness();
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',{...customer,userId:'99'}),errorCode('SERVICE_REQUEST_NOT_FOUND'));
  h.current = {...request(),isTestRequest:true};
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer),errorCode('SERVICE_REQUEST_NOT_FOUND'));
  h.current = null;
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer),errorCode('SERVICE_REQUEST_NOT_FOUND'));
});
for (const status of ['PENDING','CONFIRMED']) {
  test(`bank ${status} prevents PayPal preparation`, async () => {
    const h = harness();h.bank(status);
    await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer),errorCode('BANK_PAYMENT_CONFLICT'));
    assert.equal(h.rows.length,0);
  });
}
for (const status of ['READY','REJECTED','CANCELLED']) {
  test(`bank ${status} is not treated as paid or pending`, async () => {
    const h = harness();h.bank(status);await h.foundation.prepare(1n,'REPAIR',customer);assert.equal(h.rows.length,1);
  });
}
test('sequential and concurrent preparation reuses a single untouched reservation', async () => {
  const h = harness();
  const rows = await Promise.all(Array.from({length:5}, () => h.foundation.prepare(1n,'REPAIR',customer)));
  assert.equal(new Set(rows.map(row => row.id)).size,1);assert.equal(h.rows.length,1);assert.equal(h.events.length,1);
});
test('changed amount cannot reuse preparation', async () => {
  const h = harness();await h.foundation.prepare(1n,'REPAIR',customer);
  h.current = {...request(),repairAmountDue:decimal(330000)};
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer),errorCode('PAYPAL_PAYMENT_CONFLICT'));
});
for (const status of BLOCKING_PAYMENT_STATUSES) {
  test(`${status} blocks cash/bank confirmation even if expiration is old`, async () => {
    const h = harness();const row = await h.foundation.prepare(1n,'REPAIR',customer);
    row.status = status;row.expiresAt = new Date(0);
    await assert.rejects(assertNoPaypalConflict(h.tx,1n,'REPAIR',true),errorCode('PAYPAL_PAYMENT_CONFLICT'));
    if (status !== 'PREPARED') await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer),errorCode('PAYPAL_PAYMENT_CONFLICT'));
  });
}
test('active key still blocks an inconsistent terminal status', async () => {
  const h = harness();const row = await h.foundation.prepare(1n,'REPAIR',customer);row.status='FAILED';
  await assert.rejects(assertNoPaypalConflict(h.tx,1n,'REPAIR',true),errorCode('PAYPAL_PAYMENT_CONFLICT'));
});
test('completed payment blocks recollection even if active key was released', async () => {
  const h = harness();const row=await h.foundation.prepare(1n,'REPAIR',customer);row.status='COMPLETED';row.activePaymentKey=null;
  await assert.rejects(assertNoPaypalConflict(h.tx,1n,'REPAIR',true),errorCode('PAYPAL_PAYMENT_CONFLICT'));
});
for (const status of ['FAILED','CANCELLED','EXPIRED'] as const) {
  test(`terminal ${status} with released key permits safe new preparation`, async () => {
    const h = harness();const old = await h.foundation.prepare(1n,'REPAIR',customer);old.status=status;old.activePaymentKey=null;
    await assertNoPaypalConflict(h.tx,1n,'REPAIR',true);
    const next = await h.foundation.prepare(1n,'REPAIR',customer);
    assert.notEqual(next.id,old.id);assert.notEqual(next.createRequestKey,old.createRequestKey);
  });
}
test('disabled guard does not query missing tables on old databases', async () => {
  await assertNoPaypalConflict({} as Prisma.TransactionClient,1n,'REPAIR',false);
});
test('no hold means legacy cash/bank paths remain available; purposes are isolated', async () => {
  const h=harness();await assertNoPaypalConflict(h.tx,1n,'REPAIR',true);
  await h.foundation.prepare(1n,'REPAIR',customer);
  await assertNoPaypalConflict(h.tx,1n,'INSPECTION',true);
  assert.notEqual(activePaymentKey(1n,'REPAIR'),activePaymentKey(1n,'INSPECTION'));
});
test('audit failure rolls back reservation; old request remains unchanged', async () => {
  const h=harness(), before={...h.current};h.failAudit();
  await assert.rejects(h.foundation.prepare(1n,'REPAIR',customer),/Audit unavailable/);
  assert.equal(h.rows.length,0);assert.equal(h.events.length,0);assert.deepEqual(h.current,before);
});
test('migration adds only new tables/indexes/FKs, no existing data updates', () => {
  const sql=readFileSync(new URL('../../../prisma/migrations/20261116090000_payment_foundation/migration.sql',import.meta.url),'utf8');
  assert.equal((sql.match(/CREATE TABLE/g)??[]).length,3);
  assert.doesNotMatch(sql,/\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE|RENAME)\s+(TABLE|FROM|INTO|`service_requests`)/i);
  const altered=[...sql.matchAll(/ALTER TABLE `([^`]+)`/g)].map(match=>match[1]);
  assert.ok(altered.every(table=>['payment_transactions','payment_transaction_events','payment_webhook_events'].includes(table!)));
  for(const index of ['pay_active_key_uq','pay_order_uq','pay_capture_uq','pay_webhook_event_uq']) assert.ok(sql.includes(index));
});
