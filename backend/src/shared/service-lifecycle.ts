const repairStates=new Set(['TRAVELING','INSPECTING','AWAITING_QUOTE_APPROVAL','QUOTE_APPROVED','REPAIRING','AWAITING_CUSTOMER_CONFIRMATION','COMPLETED','CANCELLED','REPAIR_DECLINED','CLOSED']);
// status is a compatibility projection for older clients; dispatch has its own state.
export function withServiceLifecycle<T extends object>(data:T):T {
  const value=data as Record<string,unknown>;
  const legacy=typeof value.status==='string'?value.status:(value.status as {set?:string}|undefined)?.set;
  if(legacy&&!value.serviceStatus)value.serviceStatus=repairStates.has(legacy)?legacy:'WAITING_SERVICE';
  if(legacy==='CANCELLED')value.assignmentStatus='CANCELLED';
  return data;
}
