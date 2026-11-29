import {Badge,Button,Collapse,Empty,List,Modal,Typography,notification} from 'antd'
import {BellOutlined} from '@ant-design/icons'
import {useCallback,useEffect,useRef,useState} from 'react'
import {dispatchNotifications,readDispatchNotice,type DispatchNotice} from '../features/assignment/assignment.api'
export function DispatchNotifications({bell=false}:{bell?:boolean}){
  const [open,setOpen]=useState(false)
  const [items,setItems]=useState<DispatchNotice[]>([]);const [error,setError]=useState(false)
  const [notices,contextHolder]=notification.useNotification()
  const seen=useRef(new Set<string>())
  const load=useCallback(async()=>{try{const next=await dispatchNotifications();const fresh=next.filter(item=>!item.readAt&&!seen.current.has(item.id));next.forEach(item=>seen.current.add(item.id));if(fresh.length){const latest=fresh[0];notices.info({key:latest.id,title:latest.title,description:latest.body,duration:8})}setItems(next);setError(false)}catch{setError(true)}},[notices])
  useEffect(()=>{const first=window.setTimeout(()=>void load(),0);const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load()},15000);const focus=()=>void load();window.addEventListener('focus',focus);return()=>{window.clearTimeout(first);window.clearInterval(timer);window.removeEventListener('focus',focus)}},[load])
  const content=<>{error&&<Typography.Text type="danger">Không thể tải thông báo. </Typography.Text>}<Button onClick={()=>void load()}>Cập nhật thông báo</Button>{!items.length?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có thông báo phân công"/>:<List dataSource={items} renderItem={item=><List.Item actions={!item.readAt?[<Button key="read" size="small" onClick={()=>void readDispatchNotice(item.id).then(load).catch(()=>setError(true))}>Đã đọc</Button>]:[]}><List.Item.Meta title={item.title} description={<>{item.body}<br/>{new Date(item.createdAt).toLocaleString('vi-VN')}</>}/></List.Item>}/>}</>
  const unread=items.filter(i=>!i.readAt).length
  return <>{contextHolder}{bell?<><Badge count={unread} size="small"><Button aria-label={`Thông báo, ${unread} chưa đọc`} icon={<BellOutlined/>} onClick={()=>{setOpen(true);void load()}}/></Badge><Modal open={open} title={`Thông báo (${unread} chưa đọc)`} onCancel={()=>setOpen(false)} footer={null}><div style={{maxHeight:'60vh',overflowY:'auto'}}>{content}</div></Modal></>:<Collapse style={{margin:'16px 0'}} items={[{key:'notifications',label:`Thông báo (${unread} chưa đọc)`,children:content}]} />}</>
}
