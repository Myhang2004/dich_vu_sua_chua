export type TransferDemoStatus = 'READY' | 'PENDING' | 'REJECTED' | 'CONFIRMED'
export interface TransferDemoState { status: TransferDemoStatus; customerNote: string; reviewNote: string; transaction: string; events: Array<{label:string;at:string}> }
export type TransferDemoAction = {type:'REPORT';note:string;at:string} | {type:'REJECT';note:string;at:string} | {type:'CONFIRM';note:string;transaction:string;at:string}
export function initialTransferDemo(): TransferDemoState { return {status:'READY',customerNote:'',reviewNote:'',transaction:'',events:[]} }
export function inspectionDemoMeta(request:{status:string;transferDemoStatus?:TransferDemoStatus|null;bankTransfer?:{status:string}|null}):{label:string;color:string}|undefined {
  if(request.bankTransfer)return undefined
  if(request.status!=='REPAIR_DECLINED')return undefined
  switch(request.transferDemoStatus){
    case 'CONFIRMED':return {label:'Đã xác nhận phí kiểm tra · Mô phỏng',color:'green'}
    case 'PENDING':return {label:'Chờ Admin xác nhận · Mô phỏng',color:'processing'}
    case 'REJECTED':return {label:'Cần kiểm tra chuyển khoản · Mô phỏng',color:'orange'}
    default:return undefined
  }
}
export function transferDemoReducer(state: TransferDemoState, action: TransferDemoAction): TransferDemoState {
  if(action.type==='REPORT'&&(state.status==='READY'||state.status==='REJECTED'))return {...state,status:'PENDING',customerNote:action.note.trim(),reviewNote:'',events:[...state.events,{label:'Khách báo đã chuyển khoản thử',at:action.at}]}
  if(action.type==='REJECT'&&state.status==='PENDING'&&action.note.trim().length>=5)return {...state,status:'REJECTED',reviewNote:action.note.trim(),events:[...state.events,{label:'Admin chưa xác nhận: '+action.note.trim(),at:action.at}]}
  if(action.type==='CONFIRM'&&state.status==='PENDING'&&action.note.trim().length>=5&&action.transaction.trim().length>=5)return {...state,status:'CONFIRMED',reviewNote:action.note.trim(),transaction:action.transaction.trim(),events:[...state.events,{label:'Admin xác nhận nhận đủ tiền thử',at:action.at}]}
  return state
}
