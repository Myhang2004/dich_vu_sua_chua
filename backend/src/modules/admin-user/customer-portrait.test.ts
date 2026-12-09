import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { assertCustomerPortraitAccess } from './customer-portrait.policy.js';
import { VettingPrivateFiles } from '../technician/technician-vetting.files.js';

test('Customer portraits are accessible only to the owner and admins', () => {
  assert.doesNotThrow(() => assertCustomerPortraitAccess({userId:'1',role:'CUSTOMER'},'1'));
  assert.doesNotThrow(() => assertCustomerPortraitAccess({userId:'2',role:'ADMIN'},'1'));
  assert.throws(() => assertCustomerPortraitAccess({userId:'2',role:'CUSTOMER'},'1'));
  assert.throws(() => assertCustomerPortraitAccess({userId:'1',role:'TECHNICIAN'},'1'));
});

test('Portrait storage survives a new instance and rejects invalid files and traversal', async () => {
  const directory=await mkdtemp(path.join(tmpdir(),'fixlink-customer-portrait-'));
  try {
    const store=new VettingPrivateFiles(directory);
    // Signature fixture exercises validation and persistence, not full decoding.
    const buffer=Buffer.from([255,216,255,224,0]);
    const file=await store.put({buffer,size:buffer.length,mimetype:'image/jpeg'});
    assert.deepEqual(await new VettingPrivateFiles(directory).read(file.storageKey),buffer);
    await assert.rejects(()=>store.put({buffer:Buffer.from('invalid'),size:7,mimetype:'image/jpeg'}));
    await assert.rejects(()=>store.put({buffer,size:buffer.length,mimetype:'image/svg+xml'}));
    const large=Buffer.alloc(5*1024*1024+1);buffer.copy(large);
    await assert.rejects(()=>store.put({buffer:large,size:large.length,mimetype:'image/jpeg'}));
    await assert.rejects(()=>store.read('../secret.jpg'));
    assert.equal((await readdir(directory)).length,1);
  } finally { await rm(directory,{recursive:true,force:true}); }
});
