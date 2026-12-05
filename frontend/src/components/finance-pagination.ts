export const FINANCE_PAGE_SIZE=5
export function financePagePlan(page:number,serverPageSize:number){
 const size=Number.isInteger(serverPageSize)&&serverPageSize>=FINANCE_PAGE_SIZE?serverPageSize:FINANCE_PAGE_SIZE
 const start=(page-1)*FINANCE_PAGE_SIZE
 return {serverPage:Math.floor(start/size)+1,offset:start%size}
}
export function financePageRows<T>(rows:T[],page:number,serverPageSize:number){
 const {offset}=financePagePlan(page,serverPageSize)
 return rows.slice(offset,offset+FINANCE_PAGE_SIZE)
}
