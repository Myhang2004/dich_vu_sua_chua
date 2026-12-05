import {test} from 'node:test'
import assert from 'node:assert/strict'
import {financePagePlan,financePageRows} from './finance-pagination.ts'
for(const size of [5,10,20]){
 test(`All 23 transactions remain reachable in five-row pages with backend size ${size}`,()=>{
  const transactions=Array.from({length:23},(_,i)=>i+1)
  const seen=[]
  for(let page=1;page<=5;page++){
   const plan=financePagePlan(page,size)
   const serverRows=transactions.slice((plan.serverPage-1)*size,plan.serverPage*size)
   const rows=financePageRows(serverRows,page,size)
   assert.ok(rows.length<=5)
   seen.push(...rows)
  }
  assert.deepEqual(seen,transactions)
 })
}
