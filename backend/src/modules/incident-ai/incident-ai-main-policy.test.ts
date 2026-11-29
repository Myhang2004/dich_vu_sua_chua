import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Prisma} from '../../generated/prisma/client.js';
import {assertIncidentPersistenceTarget} from './incident-ai.persistence-policy.js';
import {verifyIncidentStorageIdentity} from './incident-ai.store.js';

// Pure fixtures only. No environment file, provider or real database is used.
const url='mysql://fixture:placeholder@127.0.0.1:3306/dich_vu_sua_chua';
const approved={mainEnabled:true,mainDataDirectory:'C:\\fixture-xampp\\mysql\\data\\'};
test('Main AI requires explicit opt-in and a separately verified data directory',()=>{
 for(const options of [{},{mainEnabled:false}, {mainEnabled:true}, {...approved,mainDataDirectory:'D:/DATN/.cache/mariadb-payment-3308/data'}, {...approved,mainDataDirectory:'C:/folder/../data'}]){
  assert.throws(()=>assertIncidentPersistenceTarget(url,'development',options),{code:'AI_STORAGE_TARGET_DISABLED'});
 }
 assert.doesNotThrow(()=>assertIncidentPersistenceTarget(url,'development',approved));
 assert.doesNotThrow(()=>assertIncidentPersistenceTarget(url.replace('127.0.0.1','localhost'),'development',approved));
});
test('Main opt-in does not permit remote hosts, other schemas, ports or production',()=>{
 for(const invalid of [url.replace('127.0.0.1','remote'),url.replace('3306','3307'),url.replace('dich_vu_sua_chua','other'),url+'?database=other',url+'#other']){
  assert.throws(()=>assertIncidentPersistenceTarget(invalid,'development',approved));
 }
 assert.throws(()=>assertIncidentPersistenceTarget(url,'production',approved));
});
test('SQL identity requires main opt-in, exact port/schema and actual data directory',async()=>{
 const now=new Date('2026-11-24T00:00:00Z');
 const identity={port:3306n,db:'dich_vu_sua_chua',dir:'C:/fixture-xampp/mysql/data/',now};
 const tx=(changes:Partial<typeof identity>={})=>({$queryRaw:async()=>[{...identity,...changes}]}) as unknown as Prisma.TransactionClient;
 await assert.rejects(verifyIncidentStorageIdentity(tx()),{code:'AI_STORAGE_IDENTITY_MISMATCH'});
 assert.equal(await verifyIncidentStorageIdentity(tx(),approved),now);
 for(const changes of [{port:3307n},{db:'other'},{dir:'C:/another/mysql/data/'}])await assert.rejects(verifyIncidentStorageIdentity(tx(changes),approved),{code:'AI_STORAGE_IDENTITY_MISMATCH'});
});
test('Existing isolated test SQL identity remains allowed without main opt-in',async()=>{
 const now=new Date();
 const tx={$queryRaw:async()=>[{port:3308n,db:'fixlink_payment_test',dir:'D:\\DATN\\.cache\\mariadb-payment-3308\\data\\',now}]} as unknown as Prisma.TransactionClient;
 assert.equal(await verifyIncidentStorageIdentity(tx),now);
});
