import assert from 'node:assert/strict';
process.env.RATE_LIMIT_MAX='2';process.env.READ_RATE_LIMIT_MAX='3';process.env.AUTH_RATE_LIMIT_MAX='2';
const {app}=await import('../app.js');const {env}=await import('../config/env.js');
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
const address=server.address();if(!address||typeof address==='string')throw new Error('No port');
const base=`http://127.0.0.1:${address.port}${env.API_PREFIX}`;
const post=(path:string)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
try{
  for(let i=0;i<3;i++)assert.equal((await fetch(base+'/health')).status,200);
  const limited=await fetch(base+'/health');assert.equal(limited.status,429);assert.ok(Number(limited.headers.get('retry-after'))>0);
  assert.equal((await post('/unknown-operation')).status,404);assert.equal((await post('/unknown-operation')).status,404);assert.equal((await post('/unknown-operation')).status,429);
  assert.equal((await post('/auth/login')).status,422,'Login is independent of exhausted read/write budgets');
  assert.equal((await post('/auth/login')).status,422);
  await new Promise(resolve=>setTimeout(resolve,20));
  const locked=await post('/auth/login');assert.equal(locked.status,429);assert.equal((await locked.json() as any).error.code,'AUTH_RATE_LIMIT_EXCEEDED');
  const preflight=await fetch(base+'/auth/login',{method:'OPTIONS',headers:{Origin:env.CORS_ORIGINS[0],'Access-Control-Request-Method':'POST'}});assert.equal(preflight.status,204);
  console.log('PASS: read/write limits independent; polling cannot block login; auth limit enforced; retry-after present; preflight allowed');
}finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
