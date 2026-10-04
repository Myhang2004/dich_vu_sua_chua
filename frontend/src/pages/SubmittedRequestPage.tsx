import { ArrowLeftOutlined, CheckCircleFilled, ToolOutlined } from '@ant-design/icons'
import { Button, Spin, message } from 'antd'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { apiErrorMessage } from '../api/http'
import { runMatching } from '../features/matching/matching.api'
import { getServiceRequest, type ServiceRequest } from '../features/service-request/service-request.api'
import styles from './SubmittedRequestPage.module.scss'

export function SubmittedRequestPage() {
  const { id } = useParams(); const navigate = useNavigate(); const [request,setRequest] = useState<ServiceRequest>(); const [loading,setLoading] = useState(true); const [matching,setMatching] = useState(false)
  useEffect(() => { if (!id) return; getServiceRequest(id).then(setRequest).catch(error => message.error(apiErrorMessage(error))).finally(() => setLoading(false)) }, [id])
  const findTechnicians = async () => { if (!id) return; try { setMatching(true); await runMatching(id); navigate(`/requests/${id}/matches`) } catch(error) { message.error(apiErrorMessage(error)) } finally { setMatching(false) } }
  if (loading) return <div className={styles.loading}><Spin size="large" /></div>
  return <div className={styles.page}><header><div><a href="/app"><span><ToolOutlined /></span><b>FixLink</b></a><button onClick={() => navigate('/app')}><ArrowLeftOutlined /> Về tổng quan</button></div></header><main><section><CheckCircleFilled /><span>YÊU CẦU ĐÃ ĐƯỢC TIẾP NHẬN</span><h1>FixLink đang sẵn sàng tìm kỹ thuật viên</h1><p>Yêu cầu <strong>{request?.code}</strong> đã được lưu ở trạng thái chờ xử lý. Chưa có lịch hẹn hoặc khoản thanh toán nào được tạo.</p><div><Button size="large" onClick={() => navigate('/app')}>Về tổng quan</Button><Button type="primary" size="large" loading={matching} onClick={findTechnicians}>Xem kỹ thuật viên phù hợp</Button></div></section></main></div>
}
