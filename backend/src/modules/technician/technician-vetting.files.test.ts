import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { VettingPrivateFiles } from './technician-vetting.files.js';
import { createTechnicianVettingRouter } from './technician-vetting.routes.js';

test('Private file store generates opaque names and rejects invalid content/paths', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'fixlink-vetting-'));
  try {
    const store = new VettingPrivateFiles(directory);
    // Minimal signature fixture tests header validation only, not full image decoding.
    const buffer = Buffer.from([255, 216, 255, 224, 0]);
    const saved = await store.put({ buffer, size: buffer.length, mimetype: 'image/jpeg' });
    assert.match(saved.storageKey, /^[a-f0-9-]+\.jpg$/);
    assert.deepEqual(await store.read(saved.storageKey), buffer);
    assert.equal((await readdir(directory)).length, 1);
    await assert.rejects(store.read('../secret.jpg'));
    await assert.rejects(store.put({ buffer, size: 10, mimetype: 'image/jpeg' }));
    await assert.rejects(store.put({ buffer, size: buffer.length, mimetype: 'image/png' }));
    await assert.rejects(store.put({ buffer: Buffer.alloc(5242881), size: 5242881, mimetype: 'image/jpeg' }));
    await writeFile(path.join(directory, saved.storageKey), 'altered');
    // Integrity is verified against persisted SHA-256 by the service on submission/review.
    await store.discardUnreferencedUpload(saved.storageKey);
    assert.deepEqual(await readdir(directory), []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('Feature OFF neither constructs service nor calls auth/DB; routes absent', async () => {
  const app = express();
  app.use('/api/v1/technician-vetting', createTechnicianVettingRouter({ enabled: false,
    authenticate() { assert.fail('Auth must not be called'); }, getService() { assert.fail('Service must not be constructed'); } }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>(resolve => server.once('listening', resolve));
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/technician-vetting/me`);
    assert.equal(response.status, 404);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
