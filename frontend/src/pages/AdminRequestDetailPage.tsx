import { ArrowLeftOutlined, CalendarOutlined, CheckCircleOutlined, DownOutlined, StarFilled, TeamOutlined, ToolOutlined, UserOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Empty, Image, Spin, Tag } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { InspectionTransferDemo } from '../components/InspectionTransferDemo'
import {InspectionBankTransfer} from '../components/InspectionBankTransfer'
import {RepairPaymentPanel} from '../components/RepairPaymentPanel'
import { QuotationHistoryModal } from '../components/QuotationHistoryModal'
import {AssignmentHistory} from '../components/AssignmentHistory'
import {AdminLayout} from '../components/AdminLayout'
import {assignmentMeta} from '../features/assignment/assignment.api'
import { getAdminRequest, type AdminRequestDetail } from '../features/admin/admin.api'
import { resolveUploadUrl } from '../features/service-request/service-request.api'
import { requestStatusMeta } from './admin-request-meta'
import { inspectionDemoMeta, type TransferDemoState } from '../features/quotation/inspection-transfer-demo'
import styles from './AdminRequestDetailPage.module.scss'

const money = (value: string) => `${Number(value).toLocaleString('vi-VN')}đ`
const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' })
const time = (value: string) => new Date(value).toLocaleTimeString('vi-VN', { hour:'2-digit', minute:'2-digit' })
const bookingLabels: Record<string,string> = { PENDING:'Chờ phản hồi', ACCEPTED:'Đã chấp nhận', REJECTED:'Đã từ chối', EXPIRED:'Hết hạn', CANCELLED:'Đã hủy' }
const quoteLabels: Record<string,string> = { DRAFT:'Bản nháp', PENDING:'Chờ khách xác nhận', SUBMITTED:'Đã gửi', ACCEPTED:'Đã chấp nhận', REJECTED:'Đã từ chối', SUPERSEDED:'Đã thay thế', CANCELLED:'Đã hủy' }

export function AdminRequestDetailPage() {
  const { id } = useParams(); const navigate = useNavigate()
  const [data,setData] = useState<AdminRequestDetail>()
  const [error,setError] = useState('')
  const [historyOpen,setHistoryOpen] = useState(false)
  const [allEvents,setAllEvents] = useState(false)
  const syncDemo=useCallback((state:TransferDemoState)=>setData(current=>current&&current.id===id?{...current,transferDemo:{state}}:current),[id])
  useEffect(()=>{
    let active=true
    if(id)void getAdminRequest(id).then(value=>{if(active){setData(value);setError('')}}).catch(reason=>{if(active)setError(apiErrorMessage(reason))})
    return()=>{active=false}
  },[id])
  if(error)return <AdminLayout active="requests"><div className={styles.state}><Alert type="error" showIcon message={error}/><Button onClick={()=>navigate('/admin/requests')}>Quay lại danh sách</Button></div></AdminLayout>
  if(!data||data.id!==id)return <AdminLayout active="requests"><div className={styles.state}><Spin size="large"/></div></AdminLayout>
  const demoMeta=inspectionDemoMeta({status:data.status,transferDemoStatus:data.transferDemo?.state.status,bankTransfer:data.bankTransfer})
  const status=demoMeta??assignmentMeta(data)??requestStatusMeta[data.status]
  const demoConfirmed=Boolean(demoMeta&&data.transferDemo?.state.status==='CONFIRMED')
  const demoReceipt=data.transferDemo?.state
  const demoConfirmation=demoConfirmed?[...(demoReceipt?.events??[])].reverse().find(event=>event.label==='Admin xác nhận nhận đủ tiền thử'):undefined
  const address=[data.addressLine,data.ward,data.district,data.city].filter(Boolean).join(', ')
  const events=[...data.statusHistory].reverse()
  const visibleEvents=allEvents?events:events.slice(0,6)
  const collector=data.statusHistory.find(event=>event.changedBy?.id===data.inspectionCollectedBy)?.changedBy?.fullName??data.inspectionCollectedBy
  const summaryBooking=data.bookings.find(item=>item.status==='ACCEPTED')??data.bookings[0]

  return <AdminLayout active="requests">
    <div className={styles.content}>
      <button className={styles.breadcrumb} onClick={()=>navigate('/admin/requests')}><ArrowLeftOutlined/> Quản lý yêu cầu <span>/ Chi tiết</span></button>
      <section className={styles.heading}><div><h1>{data.title}</h1><p>{data.code}</p></div><div className={styles.headingTags}><Tag color={status.color}>{status.label}</Tag>{data.priority==='URGENT'&&<Tag color="red">Cần sửa gấp</Tag>}</div></section>
      <section className={styles.summary}>
        <article><span><UserOutlined/> Khách hàng</span><b>{data.customer.fullName}</b></article>
        <article><span><ToolOutlined/> Kỹ thuật viên</span><b>{data.assignedTechnician?.fullName??'Chưa phân công'}</b></article>
        <article><span><CalendarOutlined/> Lịch hẹn</span><b>{new Date(data.preferredStartAt).toLocaleDateString('vi-VN')}</b><small>{time(data.preferredStartAt)} – {time(data.preferredEndAt)}</small></article>
      </section>

      <div className={styles.detailLayout}>
        <div className={styles.mainColumn}>
          {data.status==='COMPLETED'&&<RepairPaymentPanel requestId={data.id} viewer="admin"/>}
          <section className={styles.card}>
            <h2>Thông tin yêu cầu</h2>
            <dl className={styles.requestInfo}><div><dt>Mô tả sự cố</dt><dd>{data.description}</dd></div><div><dt>Địa chỉ sửa chữa</dt><dd>{address}</dd></div></dl>
            <details className={styles.contactDetails}><summary>Thông tin liên hệ và tọa độ <DownOutlined/></summary>
              <Descriptions column={1} size="small">
                <Descriptions.Item label="Người liên hệ">{data.contactName}</Descriptions.Item><Descriptions.Item label="Điện thoại">{data.contactPhone}</Descriptions.Item>
                <Descriptions.Item label="Email khách hàng">{data.customer.email}</Descriptions.Item>
                <Descriptions.Item label="Điện thoại KTV">{data.assignedTechnician?.phone??'Chưa có thông tin'}</Descriptions.Item>
                <Descriptions.Item label="Ghi chú địa chỉ">{data.addressNote||'Không có'}</Descriptions.Item>
                <Descriptions.Item label="Tọa độ">{data.latitude}, {data.longitude}</Descriptions.Item><Descriptions.Item label="Ngày tạo">{dateTime(data.createdAt)}</Descriptions.Item>
              </Descriptions>
            </details>
            <div className={styles.photos}>
              {data.images.length===0?<div className={styles.photoMeta}><h3>Hình ảnh sự cố</h3><p>Chưa có ảnh đính kèm.</p></div>:<Image.PreviewGroup items={data.images.map(image=>resolveUploadUrl(image.imageUrl))}><div className={styles.photoRow}><Image src={resolveUploadUrl(data.images[0].imageUrl)} alt={`Ảnh sự cố - ${data.code}`} width={72} height={72}/><div className={styles.photoMeta}><h3>Hình ảnh sự cố</h3><p>{data.images.length} ảnh đính kèm</p></div></div></Image.PreviewGroup>}
            </div>
          </section>
          <details className={styles.assignmentDetails}>
            <summary><TeamOutlined/><div><strong>Chi tiết phân công</strong><p>{data.bookings.length} đề nghị đặt lịch{summaryBooking?' · '+(bookingLabels[summaryBooking.status]??summaryBooking.status):''}</p></div><DownOutlined/></summary>
            <div className={styles.assignmentBody}>
              <AssignmentHistory request={data}/>
              <section><div className={styles.sectionHeading}><h2>Đề nghị đặt lịch</h2><span className={styles.muted}>{data.bookings.length} đề nghị</span></div>
                {data.bookings.length===0?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị đặt lịch"/>:<div className={styles.rows}>{data.bookings.map(item=><article key={item.id}><div><b>{item.technician.user.fullName}</b><p>{dateTime(item.scheduledStartAt)} – {time(item.scheduledEndAt)}</p></div><div><Tag>{bookingLabels[item.status]??item.status}</Tag>{item.rejectionReason&&<small>Lý do: {item.rejectionReason}</small>}</div></article>)}</div>}
              </section>
            </div>
          </details>

          {data.repairDeclinedReason&&<section className={styles.card}>
            <div className={styles.sectionHeading}><h2>Không tiếp tục sửa chữa</h2><InspectionBankTransfer viewer="admin" requestId={data.id} onPaid={()=>void getAdminRequest(data.id).then(setData).catch(reason=>setError(apiErrorMessage(reason)))} onStateChange={state=>setData(current=>current?{...current,bankTransfer:state.transfer?{status:state.transfer.status}:null}:current)}/></div>
            <div className={styles.paymentSummary}><span>Phí kiểm tra</span><strong>{money(data.inspectionAmountDue??'0')}</strong><Tag color={demoMeta?.color??(data.inspectionPaymentStatus==='PAID'?'success':'default')}>{demoMeta?.label??(data.inspectionPaymentStatus==='PAID'?(data.inspectionPaymentMethod==='PAYPAL_SANDBOX'?'PayPal Sandbox (th? nghi?m)':data.inspectionPaymentMethod==='BANK_TRANSFER'?'Đã chuyển khoản':'Đã thu tiền mặt'):data.inspectionPaymentStatus==='NOT_REQUIRED'?'Không cần thanh toán':'Chưa thanh toán')}</Tag></div>
            <details><summary>Dữ liệu mô phỏng trước đây</summary><InspectionTransferDemo viewer="admin" requestId={data.id} amount={Number(data.inspectionAmountDue??0)} requestCode={data.code} onStateChange={syncDemo}/></details>
            <Descriptions column={{xs:1,sm:2}} size="small"><Descriptions.Item label="Lý do" span={2}>{data.repairDeclinedReason}</Descriptions.Item><Descriptions.Item label={demoMeta?'Người xác nhận thử':'Người thu'}>{demoMeta?(demoConfirmed?'Admin · Mô phỏng':'Chờ Admin xác nhận'):collector??'Chưa thu'}</Descriptions.Item><Descriptions.Item label={demoMeta?'Thời điểm xác nhận thử':'Thời điểm thu'}>{demoMeta?(demoConfirmation?dateTime(demoConfirmation.at):'Chưa xác nhận thử'):data.inspectionPaidAt?dateTime(data.inspectionPaidAt):'Chưa thu'}</Descriptions.Item><Descriptions.Item label={demoMeta?'Biên nhận mô phỏng':'Biên nhận'} span={2}>{demoMeta?(demoConfirmed?`${demoReceipt?.transaction} · ${demoReceipt?.reviewNote}`:demoReceipt?.reviewNote||'Chưa có xác nhận thử'):data.inspectionReceiptNote??'Chưa có'}</Descriptions.Item></Descriptions>
            {demoMeta&&<p className={styles.muted}>Đang hiển thị kết quả chuyển khoản mô phỏng. Thanh toán thật chưa thay đổi.</p>}
          </section>}

          {data.diagnostic&&<section className={styles.card}><h2>Kết quả kiểm tra</h2><Descriptions column={1} size="small"><Descriptions.Item label="Chẩn đoán">{data.diagnostic.diagnosis}</Descriptions.Item><Descriptions.Item label="Giải pháp">{data.diagnostic.recommendedSolution}</Descriptions.Item></Descriptions></section>}

          {data.quotations.length>0&&<section className={styles.card}><div className={styles.sectionHeading}><h2>Báo giá gần nhất</h2><Button onClick={()=>setHistoryOpen(true)}>Lịch sử báo giá ({data.quotations.length})</Button></div>
            <div className={styles.quotes}>{data.quotations.slice(0,1).map(item=><article key={item.id}>
              <div className={styles.quoteHeader}><b>Phiên bản {item.version}</b><Tag>{quoteLabels[item.status]??item.status}</Tag><strong>{money(item.totalAmount)}</strong></div>
              <div className={styles.costTable}><div className={styles.costHeading}><span>Hạng mục</span><span>Chi tiết</span><span>Thành tiền</span></div>
                {item.items.map(line=><div className={styles.costRow} key={line.id}><b>{line.name}</b><span>{Number(line.quantity)} {line.unit} × {money(line.unitPrice)}</span><strong>{money(line.lineTotal)}</strong></div>)}
                {Number(item.laborCost)>0&&<div className={styles.costRow}><b>Công sửa chữa</b><span>Chi phí nhân công</span><strong>{money(item.laborCost)}</strong></div>}
                <div className={styles.costRow}><b>Chi phí khác</b><span>Phụ phí phát sinh</span><strong>{money(item.additionalCost)}</strong></div>
                <div className={`${styles.costRow} ${styles.grandTotal}`}><b>Tổng cộng</b><span>Tổng giá trị báo giá</span><strong>{money(item.totalAmount)}</strong></div>
              </div>{item.note&&<p className={styles.quoteNote}><b>Ghi chú:</b> {item.note}</p>}
            </article>)}</div>
          </section>}

          {data.completion&&<section className={styles.card}><h2>Kết quả sửa chữa</h2><p><b>Công việc thực hiện:</b> {data.completion.workPerformed}</p><p><b>Bảo hành:</b> {data.completion.warrantyDays} ngày</p>{data.completion.completionNote&&<p>{data.completion.completionNote}</p>}</section>}
          {data.review&&<section className={`${styles.card} ${styles.review}`}><StarFilled/><b>{data.review.rating}/5</b><span>{data.review.comment||'Khách hàng không để lại nhận xét.'}</span></section>}
        </div>

        <aside className={styles.sidebar}>
          <section className={`${styles.card} ${styles.historyCard}`}><div className={styles.sectionHeading}><h2>Lịch sử trạng thái</h2><span className={styles.historyCount}>{events.length}</span></div><p className={styles.historyCaption}>Mới nhất trước</p>
            {events.length===0?<p className={styles.muted}>Chưa có lịch sử trạng thái.</p>:<ol className={styles.timeline}>{visibleEvents.map((item,index)=><li key={item.id} data-cancelled={item.toStatus==='CANCELLED'||undefined}><span className={styles.eventMarker}>{index===0?<CheckCircleOutlined/>:<span/>}</span><div><b>{requestStatusMeta[item.toStatus].label}</b><p>{item.changedBy?.fullName??'Hệ thống'}</p><time dateTime={item.createdAt} title={dateTime(item.createdAt)}>{time(item.createdAt)} · {new Date(item.createdAt).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit'})}</time>{item.note&&<small className={styles.historyNote}>{item.note}</small>}</div></li>)}</ol>}
            {events.length>6&&<Button block onClick={()=>setAllEvents(value=>!value)}>{allEvents?'Thu gọn lịch sử':`Xem toàn bộ ${events.length} cập nhật`}</Button>}
          </section>
        </aside>
      </div>
    </div>
    <QuotationHistoryModal requestId={historyOpen?data.id:undefined} onClose={()=>setHistoryOpen(false)}/>
  </AdminLayout>
}
