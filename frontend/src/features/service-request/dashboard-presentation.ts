import type {Booking} from '../booking/booking.api';
import type {ServiceRequest} from './service-request.api';

export type RequestFilter='all'|'attention'|'active'|'completed'|'cancelled';
export interface DashboardTask {label:string;description:string;kind:'schedule'|'quote'|'completion'|'payment'}
export function requestHeading(title:string){
 const separator=/\s+(?:-|–|·)\s+/.exec(title);
 return separator?{device:title.slice(0,separator.index),problem:title.slice(separator.index+separator[0].length)}:{device:title,problem:''};
}
export function applianceKind(name:string){
 const value=name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d');
 if(value.includes('may giat'))return 'washer';
 if(value.includes('may lanh')||value.includes('dieu hoa'))return 'aircon';
 if(value.includes('tu lanh'))return 'fridge';
 if(value.includes('nong lanh')||value.includes('nuoc nong'))return 'heater';
 return 'generic';
}
export function customerTask(request:ServiceRequest,booking?:Booking,now=Date.now()):DashboardTask|undefined{
 if(request.status==='CANCELLED'||request.status==='CLOSED')return;
 // Open dispatch work and preferred invitations wait for technicians, not customers.
 if(['OPEN_FOR_CLAIM','AUTO_ASSIGNING','NEEDS_ADMIN'].includes(request.assignmentStatus??''))return;
 if(request.status==='AWAITING_QUOTE_APPROVAL'&&booking)return {kind:'quote',label:'Xem báo giá',description:'Báo giá đang chờ bạn phản hồi.'};
 if(request.status==='AWAITING_CUSTOMER_CONFIRMATION'&&booking)return {kind:'completion',label:'Xác nhận hoàn tất',description:'Kỹ thuật viên đã báo hoàn thành công việc.'};
 const waitingBank=['PENDING','CONFIRMED'].includes(request.bankTransfer?.status??'');
 const waitingInspectionDemo=['PENDING','CONFIRMED'].includes(request.transferDemoStatus??'');
 if(request.status==='REPAIR_DECLINED'&&booking&&request.inspectionPaymentStatus==='UNPAID'&&Number(request.inspectionAmountDue)>0&&!waitingBank&&!waitingInspectionDemo)return {kind:'payment',label:'Thanh toán phí kiểm tra',description:'Phí kiểm tra của yêu cầu này chưa thanh toán.'};
 if(request.status==='COMPLETED'&&booking&&request.repairPaymentStatus==='UNPAID'&&Number(request.repairAmountDue)>0&&!waitingBank)return {kind:'payment',label:'Thanh toán sửa chữa',description:'Dịch vụ đã hoàn tất, còn khoản cần thanh toán.'};
 const unassigned=['PENDING','NO_TECHNICIAN_FOUND','AWAITING_BOOKING_CONFIRMATION'].includes(request.status)&&booking?.status!=='ACCEPTED';
 if(unassigned&&new Date(request.preferredStartAt).getTime()<=now)return {kind:'schedule',label:'Chọn lại lịch',description:'Thời gian mong muốn đã qua. Bạn có thể chọn lịch mới.'};
 if(request.status==='NO_TECHNICIAN_FOUND'||(request.status==='PENDING'&&['REJECTED','EXPIRED'].includes(booking?.status??'')))return {kind:'schedule',label:'Tìm kỹ thuật viên',description:'Chọn lại kỹ thuật viên hoặc thời gian phù hợp.'};
 if(request.status==='AWAITING_BOOKING_CONFIRMATION'&&booking?.status!=='PENDING'&&booking?.status!=='ACCEPTED')return {kind:'schedule',label:'Chọn kỹ thuật viên',description:'Xem kết quả phù hợp và chọn kỹ thuật viên ưu tiên.'};
 // No review reminder: current list API does not include whether a review exists.
}
export function matchesRequestFilter(request:ServiceRequest,filter:RequestFilter,task?:DashboardTask){
 if(filter==='attention')return Boolean(task);
 if(filter==='active')return !['COMPLETED','CANCELLED','CLOSED'].includes(request.status);
 if(filter==='completed')return ['COMPLETED','CLOSED'].includes(request.status);
 if(filter==='cancelled')return request.status==='CANCELLED';
 return true;
}
export function isUpcomingBooking(booking:Booking,now=Date.now()){
 return booking.status==='ACCEPTED'&&Boolean(booking.serviceRequest)&&!['COMPLETED','CANCELLED','CLOSED','REPAIR_DECLINED'].includes(booking.serviceRequest.status)&&new Date(booking.scheduledStartAt).getTime()>now;
}
export function hasDashboardDestination(request:ServiceRequest,booking?:Booking){
 return Boolean(booking)||['OPEN_FOR_CLAIM','AUTO_ASSIGNING','NEEDS_ADMIN'].includes(request.assignmentStatus??'')||['PENDING','MATCHING','NO_TECHNICIAN_FOUND','AWAITING_BOOKING_CONFIRMATION'].includes(request.status);
}
export function dashboardActionLabel(request:ServiceRequest,task?:DashboardTask){
 if(task)return task.kind==='payment'?'Thanh toán':task.label;
 if(['REPAIR_DECLINED','COMPLETED'].includes(request.status)&&request.bankTransfer?.status==='PENDING')return 'Theo dõi thanh toán';
 if(request.status==='COMPLETED')return 'Xem kết quả';
 if(['CLOSED','CANCELLED','REPAIR_DECLINED'].includes(request.status))return 'Xem yêu cầu';
 if(['OPEN_FOR_CLAIM','AUTO_ASSIGNING','NEEDS_ADMIN'].includes(request.assignmentStatus??''))return 'Theo dõi phân công';
 if(['ASSIGNED','TRAVELING','INSPECTING','QUOTE_APPROVED','REPAIRING'].includes(request.status))return 'Theo dõi tiến độ';
 if(request.status==='AWAITING_BOOKING_CONFIRMATION')return 'Xem lịch hẹn';
 return 'Xem chi tiết';
}
