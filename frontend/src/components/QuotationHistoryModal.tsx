import { Alert, Collapse, Empty, Modal, Spin, Tag, Timeline } from 'antd'
import { useEffect, useState } from 'react'
import { apiErrorMessage } from '../api/http'
import { getQuotationHistory, type QuotationHistory } from '../features/quotation/quotation.api'

const money = (value: string | number) => Number(value).toLocaleString('vi-VN') + 'đ'
const statusLabels: Record<string,string> = { PENDING:'Chờ khách xác nhận', ACCEPTED:'Đã chấp nhận', REJECTED:'Đã yêu cầu điều chỉnh / từ chối', SUPERSEDED:'Đã thay thế', CANCELLED:'Đã hủy', DRAFT:'Bản nháp' }
const actionLabels: Record<string,string> = { QUOTATION_SUBMITTED:'Gửi báo giá', QUOTATION_REJECTED:'Khách yêu cầu điều chỉnh', QUOTATION_ACCEPTED:'Khách đồng ý', QUOTATION_PRICE_RETAINED:'KTV giữ nguyên giá và gửi giải thích' }

export function QuotationHistoryModal({ requestId, onClose }: {requestId?:string;onClose:()=>void}) {
  return <Modal open={Boolean(requestId)} onCancel={onClose} footer={null} title="Lịch sử báo giá và trao đổi" width={760}>
    {requestId&&<QuotationHistoryContent key={requestId} requestId={requestId}/>}
  </Modal>
}

function QuotationHistoryContent({requestId}:{requestId:string}) {
  const [data,setData]=useState<QuotationHistory>();const [error,setError]=useState('')
  useEffect(()=>{let active=true;void getQuotationHistory(requestId).then(value=>{if(active)setData(value)}).catch(e=>{if(active)setError(apiErrorMessage(e))});return()=>{active=false}},[requestId])
  return <>
    {error?<Alert type="error" showIcon message={error}/>:!data?<Spin/>:data.quotations.length===0?<Empty description="Chưa có báo giá"/>:<>
      <Collapse items={data.quotations.map(quote=>({key:quote.id,label:<span>Phiên bản {quote.version} · <b>{money(quote.totalAmount)}</b> <Tag>{statusLabels[quote.status]??quote.status}</Tag></span>,children:<>
        <p><b>Kết luận kiểm tra:</b> {quote.diagnostic.diagnosis}</p><p><b>Phương án:</b> {quote.diagnostic.recommendedSolution}</p>
        {quote.items.map(item=><p key={item.id}>{item.name} · {Number(item.quantity)} {item.unit} × {money(item.unitPrice)} = <b>{money(item.lineTotal)}</b></p>)}
        {Number(quote.laborCost)>0&&<p>Công sửa: {money(quote.laborCost)}</p>}
        <p>Chi phí khác: {money(quote.additionalCost)}</p>{quote.note&&<p>Ghi chú: {quote.note}</p>}
        {quote.rejectionReason&&<p><b>Phản hồi của khách:</b> {quote.rejectionReason}</p>}{quote.technicianResponse&&<p><b>Giải thích của KTV:</b> {quote.technicianResponse}</p>}
      </>}))}/>
      <h3>Lịch sử trao đổi</h3><Timeline items={data.events.map(event=>({children:<><b>{actionLabels[event.action]??event.action}{event.metadata?.version?' · Phiên bản '+event.metadata.version:''}</b><p>{event.changedBy?.fullName??'Hệ thống'} · {new Date(event.createdAt).toLocaleString('vi-VN')}</p>{event.note&&<p>{event.note}</p>}</>}))}/>
    </>}
  </>
}
