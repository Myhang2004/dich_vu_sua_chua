import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { googleTestSqlUtc } from './google-test-time.mjs';

test('UTC fixture timestamps do not depend on local or daylight-saving timezone', () => {
  const moduleUrl = new URL('./google-test-time.mjs', import.meta.url).href;
  for (const TZ of ['UTC', 'Asia/Ho_Chi_Minh', 'America/Los_Angeles']) {
    const code = `import {googleTestSqlUtc} from ${JSON.stringify(moduleUrl)}; console.log(googleTestSqlUtc(new Date('2026-12-03T00:00:00.123Z')));`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), '2026-12-03 00:00:00.123');
  }
});
test('Invalid fixture date fails before SQL', () => {
  assert.throws(() => googleTestSqlUtc(new Date(NaN)), /INVALID_TEST_TIME/);
});
