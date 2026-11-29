import {Alert,Button,Form,Input,Modal,Rate,Spin} from 'antd'
import {GiftOutlined,StarOutlined} from '@ant-design/icons'
import styles from './InspectionReviewPanel.module.scss'
import {useEffect,useState} from 'react'
import {createReview,getMyReview,type Review,type ReviewInput} from '../features/completion/completion.api'
import {apiErrorMessage} from '../api/http'
import {getVoucherWallet,type VoucherWallet} from '../features/completion/voucher.api'
import {Link} from 'react-router-dom'

export function InspectionReviewPanel({requestId,kind='INSPECTION',compact=false}:{requestId:string;kind?:'INSPECTION'|'REPAIR';compact?:boolean}){
  const [review,setReview]=useState<Review|null>(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [form]=Form.useForm<ReviewInput>()
  const rating=Form.useWatch('rating',form)
  const [wallet,setWallet]=useState<VoucherWallet>()
  useEffect(()=>{let active=true;getVoucherWallet(requestId).then(w=>{if(active)setWallet(w)}).catch(()=>{});return()=>{active=false}},[requestId])
  useEffect(()=>{let active=true;getMyReview(requestId).then(r=>{if(active)setReview(r)}).catch(e=>{if(active)setError(apiErrorMessage(e))});return()=>{active=false}},[requestId])
  const submit=async(values:ReviewInput)=>{setBusy(true);setError('');try{await createReview(requestId,values);setReview(await getMyReview(requestId));setOpen(false);setWallet(await getVoucherWallet(requestId))}catch(e){setError(apiErrorMessage(e))}finally{setBusy(false)}}
  return <section className={compact?styles.compactPanel:styles.panel}>
    {compact?<>
      <div className={styles.compactHeading}><span className={styles.giftIcon}><GiftOutlined/></span><div><span className={styles.eyebrow}>{review?'CẢM ƠN BẠN ĐÃ ĐÁNH GIÁ':'QUÀ CẢM ƠN TỪ FIXLINK'}</span><h3>{review?(wallet?.items[0]?'Bạn đã nhận ưu đãi 10%':'Cảm ơn bạn đã chia sẻ!'):'Giảm 10% phí kiểm tra'}</h3><p>{review?`Bạn đã đánh giá dịch vụ ${review.rating}/5 sao.`:'Cho lần sử dụng dịch vụ tiếp theo.'}</p></div></div>
      {review?<>{wallet?.items[0]&&<div className={styles.compactVoucher}><strong>{wallet.items[0].code}</strong><span>Hạn dùng: {new Date(wallet.items[0].expiresAt).toLocaleDateString('vi-VN')}</span><Link to="/vouchers">Xem ưu đãi của tôi</Link></div>}</>:<>
        <div className={styles.compactTerms}><strong>{wallet?.enabled?'Đánh giá dịch vụ để nhận voucher':'Chương trình ưu đãi dự kiến'}</strong><span>{wallet?.enabled?'Sử dụng một lần · Hiệu lực 30 ngày':'Hiện chưa cấp voucher sau đánh giá.'}</span></div>
        {review===undefined&&!error?<div className={styles.compactLoading}><Spin/></div>:<Button className={styles.compactAction} type="primary" block icon={<StarOutlined/>} disabled={review===undefined} onClick={()=>{form.resetFields();setOpen(true)}}>Đánh giá dịch vụ</Button>}
        <p className={styles.compactFootnote}>{wallet?.enabled?'Áp dụng cho mọi đánh giá hợp lệ, không phụ thuộc số sao.':'Bạn vẫn có thể chia sẻ trải nghiệm dịch vụ với FixLink.'}</p>
      </>}
    </>:review?<><h3>Cảm ơn bạn đã chia sẻ trải nghiệm!</h3><Alert type="success" showIcon message={`Bạn đã đánh giá ${review.rating}/5 sao.`}/>{wallet?.items[0]&&<div className={styles.offer} style={{marginTop:16}}><GiftOutlined/><div><strong>Bạn đã nhận voucher giảm 10%</strong><span>Mã: {wallet.items[0].code}</span><span>Hạn dùng: {new Date(wallet.items[0].expiresAt).toLocaleDateString('vi-VN')}</span><Link to="/vouchers">Xem ưu đãi của tôi</Link></div></div>}</>:<>
      <div className={styles.icon}><StarOutlined/></div>
      <h3>{wallet?.enabled?'Đánh giá dịch vụ – Nhận ưu đãi 10%':'Chia sẻ trải nghiệm – Khám phá ưu đãi 10%'}</h3>
      <p className={styles.description}>{kind==='REPAIR'?'Chia sẻ trải nghiệm sửa chữa và thái độ phục vụ của kỹ thuật viên.':'Đánh giá trải nghiệm kiểm tra và tư vấn để FixLink phục vụ bạn tốt hơn.'}</p>
      <div className={styles.offer}><GiftOutlined/><div><strong>GIẢM 10% PHÍ KIỂM TRA</strong><span>Cho lần sử dụng FixLink tiếp theo</span></div><small>{wallet?.enabled?'Quà cảm ơn':'Sắp ra mắt'}</small></div>
      <p className={styles.terms}>{wallet?.enabled?'Dành cho':'Ưu đãi dự kiến dành cho'} mọi đánh giá hợp lệ, không phụ thuộc số sao. Voucher dùng một lần, có hiệu lực 30 ngày.</p>
      {!wallet?.enabled&&<p className={styles.preview}>Minh họa chương trình ưu đãi · Hiện hệ thống chưa cấp voucher sau đánh giá.</p>}
      {review===undefined&&!error?<Spin/>:<Button className={styles.action} type="primary" icon={<StarOutlined/>} disabled={review===undefined} onClick={()=>{form.resetFields();setOpen(true)}}>{wallet?.enabled?'Gửi đánh giá để nhận voucher':'Viết đánh giá dịch vụ'}</Button>}
    </>}
    {error&&<Alert style={{marginTop:12}} type="error" message={error}/>}
    <Modal className={styles.reviewModal} open={open} width={480} centered footer={null} title={<div className={styles.reviewHero}><span className={styles.reviewStar}><StarOutlined/></span><h2>Bạn hài lòng với dịch vụ chứ?</h2><p>Chia sẻ trải nghiệm của bạn cùng FixLink.</p></div>} onCancel={()=>setOpen(false)}>
      <Form form={form} layout="vertical" onFinish={submit} className={styles.reviewForm}>
        <div className={styles.overallRating}>
          <Form.Item name="rating" rules={[{required:true,message:'Vui lòng chọn số sao'}]}><Rate aria-label="Đánh giá chung" tooltips={['Rất không hài lòng','Chưa hài lòng','Bình thường','Hài lòng','Rất hài lòng']}/></Form.Item>
          <p aria-live="polite">{rating?['','Rất không hài lòng','Chưa hài lòng','Bình thường','Hài lòng','Rất hài lòng'][rating]:'Chọn mức độ hài lòng'}</p>
        </div>
        <div className={styles.detailHeader}><h3>Đánh giá chi tiết</h3><span>Tùy chọn</span></div>
        <div className={styles.detailRatings}>
          <div className={styles.detailRatingRow}><span>Đúng giờ</span><Form.Item name="punctualityRating"><Rate aria-label="Đúng giờ"/></Form.Item></div>
          <div className={styles.detailRatingRow}><span>{kind==='REPAIR'?'Chất lượng sửa chữa':'Chất lượng kiểm tra và tư vấn'}</span><Form.Item name="qualityRating"><Rate aria-label={kind==='REPAIR'?'Chất lượng sửa chữa':'Chất lượng kiểm tra và tư vấn'}/></Form.Item></div>
          <div className={styles.detailRatingRow}><span>Thái độ phục vụ</span><Form.Item name="attitudeRating"><Rate aria-label="Thái độ phục vụ"/></Form.Item></div>
        </div>
        <Form.Item className={styles.commentField} name="comment" label="Nhận xét (Tùy chọn)"><Input.TextArea rows={3} maxLength={2000} placeholder="Bạn có muốn chia sẻ thêm điều gì không?"/></Form.Item>
        {wallet?.enabled&&<div className={styles.reviewReward}><GiftOutlined/><div><strong>Nhận voucher giảm 10% phí kiểm tra</strong><span>Áp dụng cho mọi đánh giá hợp lệ.</span></div></div>}
        {error&&<Alert className={styles.reviewError} type="error" message={error}/>}
        <div className={styles.reviewFooter}><Button onClick={()=>setOpen(false)}>Để sau</Button><Button type="primary" htmlType="submit" loading={busy} disabled={!rating}>Gửi đánh giá</Button></div>
      </Form>
    </Modal>
  </section>
}
