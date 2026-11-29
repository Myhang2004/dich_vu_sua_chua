import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applianceKind,customerTask,dashboardActionLabel,hasDashboardDestination,isUpcomingBooking,matchesRequestFilter,requestHeading} from '../src/features/service-request/dashboard-presentation.ts';
import type {ServiceRequest} from '../src/features/service-request/service-request.api.ts';
import type {Booking} from '../src/features/booking/booking.api.ts';
const now=Date.parse('2026-11-24T10:00:00Z');
const request=(changes:Partial<ServiceRequest>={})=>({id:'1',title:'Máy lạnh - Chảy nước',status:'ASSIGNED',preferredStartAt:'2026-11-26T00:00:00Z',...changes}) as ServiceRequest;
const booking=(changes:Partial<Booking>={})=>({id:'1',status:'ACCEPTED',scheduledStartAt:'2026-11-26T00:00:00Z',serviceRequest:{id:'1',status:'ASSIGNED'},...changes}) as Booking;
test('Canonical title split keeps full problem and unknown titles intact',()=>{
 assert.deepEqual(requestHeading('Máy lạnh - Chảy nước - Liên tục'),{device:'Máy lạnh',problem:'Chảy nước - Liên tục'});
 assert.deepEqual(requestHeading('Thiết bị khác'),{device:'Thiết bị khác',problem:''});
});
test('Device icon selection supports Vietnamese names and safe fallback',()=>{
 assert.equal(applianceKind('Máy giặt'),'washer');assert.equal(applianceKind('Điều hòa'),'aircon');assert.equal(applianceKind('Tủ lạnh'),'fridge');assert.equal(applianceKind('Bình nóng lạnh'),'heater');assert.equal(applianceKind('Thiết bị mới'),'generic');
});
test('Only customer decisions become tasks, not invitations awaiting technicians',()=>{
 assert.equal(customerTask(request({status:'AWAITING_BOOKING_CONFIRMATION'}),booking({status:'PENDING'}),now),undefined);
 assert.equal(customerTask(request({status:'AWAITING_QUOTE_APPROVAL'}),booking(),now)?.kind,'quote');
 assert.equal(customerTask(request({status:'AWAITING_CUSTOMER_CONFIRMATION'}),booking(),now)?.kind,'completion');
 for(const assignmentStatus of ['OPEN_FOR_CLAIM','AUTO_ASSIGNING','NEEDS_ADMIN'] as const)assert.equal(customerTask(request({status:'PENDING',assignmentStatus}),undefined,now),undefined);
});
test('Unpaid positive fees surface; paid, waived, unknown and pending transfers do not',()=>{
 const unpaid=request({status:'REPAIR_DECLINED',inspectionPaymentStatus:'UNPAID',inspectionAmountDue:'70000'});
 assert.equal(customerTask(unpaid,booking(),now)?.kind,'payment');
 for(const changes of [{inspectionPaymentStatus:'PAID'},{inspectionPaymentStatus:'NOT_REQUIRED'},{inspectionAmountDue:'0'},{inspectionAmountDue:null},{bankTransfer:{status:'PENDING'}},{bankTransfer:{status:'CONFIRMED'}},{transferDemoStatus:'PENDING'},{transferDemoStatus:'CONFIRMED'}] as Partial<ServiceRequest>[])assert.equal(customerTask({...unpaid,...changes},booking(),now),undefined);
 assert.equal(customerTask(unpaid,undefined,now),undefined);
});
test('Repair reminder needs completed service, explicit unpaid state and positive due',()=>{
 const repair=request({status:'COMPLETED',repairPaymentStatus:'UNPAID',repairAmountDue:'322000'});
 assert.equal(customerTask(repair,booking(),now)?.label,'Thanh toán sửa chữa');
 assert.equal(customerTask({...repair,repairPaymentStatus:'PAID'},booking(),now),undefined);
 assert.equal(customerTask({...repair,repairPaymentStatus:undefined},booking(),now),undefined);
});
test('Completed paid request never fabricates a missing review',()=>{
 assert.equal(customerTask(request({status:'COMPLETED',repairPaymentStatus:'PAID'}),booking(),now),undefined);
 assert.equal(customerTask(request({status:'CLOSED',inspectionPaymentStatus:'PAID'}),booking(),now),undefined);
});
test('Schedule reminder does not override accepted bookings and active preferred invitations',()=>{
 assert.equal(customerTask(request({status:'PENDING',preferredStartAt:'2026-11-20T00:00:00Z'}),undefined,now)?.label,'Chọn lại lịch');
 assert.equal(customerTask(request({status:'PENDING',preferredStartAt:'2026-11-20T00:00:00Z'}),booking(),now),undefined);
 assert.equal(customerTask(request({status:'AWAITING_BOOKING_CONFIRMATION'}),undefined,now)?.label,'Chọn kỹ thuật viên');
});
test('Filters distinguish completed/closed/cancelled and match actual tasks',()=>{
 assert.equal(matchesRequestFilter(request({status:'CLOSED'}),'completed'),true);
 assert.equal(matchesRequestFilter(request({status:'CANCELLED'}),'active'),false);
 assert.equal(matchesRequestFilter(request({status:'CANCELLED'}),'cancelled'),true);
 assert.equal(matchesRequestFilter(request(),'attention'),false);
 assert.equal(matchesRequestFilter(request(),'attention',{kind:'quote',label:'test',description:'test'}),true);
});
test('Upcoming appointments exclude past, invalid, pending and terminal bookings',()=>{
 assert.equal(isUpcomingBooking(booking(),now),true);
 for(const changes of [{scheduledStartAt:'2026-11-20T00:00:00Z'},{scheduledStartAt:'invalid'},{status:'PENDING'},{serviceRequest:{status:'COMPLETED'}},{serviceRequest:{status:'CLOSED'}},{serviceRequest:{status:'REPAIR_DECLINED'}}] as Partial<Booking>[])assert.equal(isUpcomingBooking(booking(changes),now),false);
});
test('Detail controls only activate when an existing dashboard destination is available',()=>{
 assert.equal(hasDashboardDestination(request({status:'COMPLETED'})),false);
 assert.equal(hasDashboardDestination(request({status:'COMPLETED'}),booking()),true);
 assert.equal(hasDashboardDestination(request({status:'PENDING'})),true);
 assert.equal(hasDashboardDestination(request({status:'ASSIGNED',assignmentStatus:'OPEN_FOR_CLAIM'})),true);
});
test('Contextual action labels do not imply paying twice or reviewing an unknown review state',()=>{
 assert.equal(dashboardActionLabel(request({status:'AWAITING_QUOTE_APPROVAL'}),{kind:'quote',label:'Xem báo giá',description:''}),'Xem báo giá');
 assert.equal(dashboardActionLabel(request({status:'COMPLETED'})),'Xem kết quả');
 assert.equal(dashboardActionLabel(request({status:'COMPLETED',bankTransfer:{status:'PENDING'}})),'Theo dõi thanh toán');
 assert.equal(dashboardActionLabel(request({assignmentStatus:'OPEN_FOR_CLAIM'})),'Theo dõi phân công');
 assert.equal(dashboardActionLabel(request({status:'REPAIRING'})),'Theo dõi tiến độ');
});
