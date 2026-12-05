import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { assertVettingTarget, legacyVettingWriteBlocked } from './technician-vetting.policy.js';
import { TechnicianVettingService } from './technician-vetting.service.js';

const config = { enabled: true, mainEnabled: true, nodeEnv: 'development', host: '127.0.0.1', port: 3000,
  databaseUrl: 'mysql://offline@127.0.0.1:3306/dich_vu_sua_chua' };
test('Main opt-in requires exact loopback backend, database and development mode', () => {
  assert.doesNotThrow(() => assertVettingTarget(config));
  for (const change of [{mainEnabled:false},{nodeEnv:'production'},{port:3001},{host:'0.0.0.0'},
    {databaseUrl:config.databaseUrl.replace('3306','3308')},{databaseUrl:config.databaseUrl+'?target=other'},
    {databaseUrl:config.databaseUrl.replace('dich_vu_sua_chua','other')}]) {
    assert.throws(() => assertVettingTarget({...config,...change}));
  }
  assert.doesNotThrow(() => assertVettingTarget({...config,enabled:false,databaseUrl:'invalid'}));
});
test('Legacy approval and professional edits cannot bypass versioned review when ON', () => {
  for (const [method,route,body] of [['PATCH','/1/approval',{status:'APPROVED'}],['PATCH','/1/approval',{status:'REJECTED'}],
    ['PUT','/me/skills',{skills:[]}],['PATCH','/me',{bio:null}],['PATCH','/me',{experienceYears:0}],
    ['PATCH','/me',{bio:'changed',workingStatus:'AVAILABLE'}]] as const) {
    assert.equal(legacyVettingWriteBlocked(true,method,route,body),true);
    assert.equal(legacyVettingWriteBlocked(false,method,route,body),false);
  }
});
test('Unrelated location, radius and working-status updates remain available', () => {
  for (const body of [{serviceRadiusKm:20},{baseLatitude:16,baseLongitude:108},{workingStatus:'OFFLINE'}]) {
    assert.equal(legacyVettingWriteBlocked(true,'PATCH','/me',body),false);
  }
});
test('Main readiness rejects the wrong data directory and missing vetting columns', async () => {
  let directory='D:/FixLinkData/mariadb-main/data/', missing=false;
  const names=['vetting_documents','vetting_review_note','vetting_version','vetting_submitted_version','vetting_submitted_at','vetting_needs_additions'];
  const db={$queryRaw:async(sql:TemplateStringsArray)=>sql.join('').includes('@@datadir')?
    [{db:'dich_vu_sua_chua',port:3306n,dir:directory}]:(missing?[]:names.map(name=>({name})))} as unknown as PrismaClient;
  await new TechnicianVettingService(db,config).verifyReady();
  directory='C:/xampp/mysql/data/';
  await assert.rejects(new TechnicianVettingService(db,config).verifyReady());
  directory='D:/FixLinkData/mariadb-main/data/'; missing=true;
  await assert.rejects(new TechnicianVettingService(db,config).verifyReady());
});
