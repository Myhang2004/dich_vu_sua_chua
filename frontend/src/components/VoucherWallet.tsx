import {Alert,Button,Empty,Modal,Skeleton,Tabs,Typography} from 'antd'
import {ArrowLeftOutlined,ArrowRightOutlined,ClockCircleOutlined,GiftOutlined,PercentageOutlined} from '@ant-design/icons'
import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {getVoucherWallet,type ReviewVoucher,type VoucherWallet as Wallet} from '../features/completion/voucher.api'
import {apiErrorMessage} from '../api/http'
import styles from './VoucherWallet.module.scss'
type Filter='AVAILABLE'|'USED'|'EXPIRED'|'HELD'
const group=(status:string):Filter=>status==='AVAILABLE'||status==='USED'||status==='EXPIRED'?status:'HELD'
const statusLabel=(status:string)=>status==='AVAILABLE'?'Khả dụng':status==='USED'?'Đã sử dụng':status==='EXPIRED'?'Hết hạn':'Đang giữ cho giao dịch'
export function VoucherWallet(){
  const [wallet,setWallet]=useState<Wallet>(),[error,setError]=useState('')
  const [filter,setFilter]=useState<Filter>('AVAILABLE'),[selected,setSelected]=useState<ReviewVoucher|null>(null)
  useEffect(()=>{let active=true;getVoucherWallet().then(data=>{if(active)setWallet(data)}).catch(e=>{if(active)setError(apiErrorMessage(e))});return()=>{active=false}},[])
  const count=(key:Filter)=>wallet?.items.filter(v=>group(v.status)===key).length??0
  const items=wallet?.items.filter(v=>group(v.status)===filter)??[]
  return <main className={styles.page}><div className={styles.content}>
    <Link className={styles.back} to="/app"><ArrowLeftOutlined/> Về tổng quan</Link>
    <header className={styles.heading}><span className={styles.headingIcon}><GiftOutlined/></span><div><h1>Ưu đãi của tôi</h1><p>{wallet?.enabled?`Bạn đang có ${count('AVAILABLE')} voucher khả dụng`:'Ưu đãi dành cho lần sử dụng FixLink tiếp theo.'}</p></div></header>
    {error?<Alert type="error" message={error}/>:!wallet?<Skeleton active paragraph={{rows:5}}/>:!wallet.enabled?<Alert type="info" message="Chương trình voucher chưa được bật"/>:<>
      <Tabs className={styles.filters} activeKey={filter} onChange={key=>setFilter(key as Filter)} items={[
        {key:'AVAILABLE',label:`Khả dụng (${count('AVAILABLE')})`},
        {key:'USED',label:`Đã sử dụng${count('USED')?` (${count('USED')})`:''}`},
        {key:'EXPIRED',label:`Hết hạn${count('EXPIRED')?` (${count('EXPIRED')})`:''}`},
        ...(count('HELD')?[{key:'HELD',label:`Đang giữ (${count('HELD')})`}]:[]),
      ]}/>
      {!items.length?<div className={styles.empty}><Empty description={!wallet.items.length?'Bạn chưa có voucher. Chia sẻ đánh giá sau dịch vụ để nhận ưu đãi.':filter==='AVAILABLE'?'Bạn chưa có voucher khả dụng.':filter==='USED'?'Bạn chưa sử dụng voucher nào.':filter==='EXPIRED'?'Bạn chưa có voucher hết hạn.':'Không có voucher đang giữ cho giao dịch.'}/></div>:<div className={styles.list}>{items.map(v=><article className={`${styles.voucher} ${v.status!=='AVAILABLE'?styles.inactive:''}`} key={v.id}>
        <div className={styles.voucherBody}>
          <div className={styles.discount}><PercentageOutlined/><strong>{v.percent}%</strong><span>GIẢM GIÁ</span></div>
          <div className={styles.information}><div className={styles.titleRow}><h2>Giảm {v.percent}% phí kiểm tra</h2><span className={styles.status}>{statusLabel(v.status)}</span></div><p>Dành cho lần sửa chữa tiếp theo.</p><p className={styles.expiry}><ClockCircleOutlined/> Hạn sử dụng: <time dateTime={v.expiresAt}>{new Date(v.expiresAt).toLocaleDateString('vi-VN')}</time></p><div className={styles.conditionRow}><span>Dùng một lần</span><Button type="link" onClick={()=>setSelected(v)}>Điều kiện sử dụng</Button></div></div>
        </div>
        <footer className={styles.voucherFooter}><span><GiftOutlined/> Quà cảm ơn từ FixLink</span>{v.status==='AVAILABLE'&&<Button type="primary" href="/requests/new">Đặt dịch vụ <ArrowRightOutlined/></Button>}</footer>
      </article>)}</div>}
    </>}
    <Modal open={selected!==null} title="Điều kiện sử dụng voucher" onCancel={()=>setSelected(null)} footer={<Button onClick={()=>setSelected(null)}>Đóng</Button>}>
      {selected&&<div className={styles.conditions}><strong>Giảm {selected.percent}% phí kiểm tra</strong><p>Trạng thái: {statusLabel(selected.status)}</p><p>Mã voucher: <Typography.Text copyable>{selected.code}</Typography.Text></p><p>Hạn sử dụng: {new Date(selected.expiresAt).toLocaleString('vi-VN')}</p><p>Dùng một lần cho yêu cầu tiếp theo. Chọn voucher tại bước thanh toán; không áp dụng cho linh kiện hoặc công sửa chữa.</p></div>}
    </Modal>
  </div></main>
}
