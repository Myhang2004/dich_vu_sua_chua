import {DatePicker,Form,Select} from 'antd'
import dayjs from 'dayjs'
import 'dayjs/locale/vi'
import styles from './RepairSchedulePicker.module.scss'

interface Props{start:string;end:string;onChange:(start:string,end:string)=>void}
const times=Array.from({length:96},(_,i)=>`${String(Math.floor(i/4)).padStart(2,'0')}:${String(i%4*15).padStart(2,'0')}`)
export function RepairSchedulePicker({start,end,onChange}:Props){
  const date=start?dayjs(start):null
  const from=start?dayjs(start).format('HH:mm'):'08:00'
  const to=end?dayjs(end).format('HH:mm'):'10:00'
  const options=[...new Set([...times,from,to])].sort().map(value=>({value,label:value}))
  const update=(day:string,a:string,b:string)=>onChange(`${day}T${a}`,`${day}T${b}`)
  return <Form layout="vertical">
    <Form.Item label="Ngày sửa chữa" required><DatePicker value={date?.locale('vi')} format="DD/MM/YYYY" placeholder="Chọn ngày sửa chữa" allowClear={false} style={{width:'100%'}} disabledDate={current=>current.startOf('day').isBefore(dayjs().startOf('day'))} onChange={value=>{if(value)update(value.format('YYYY-MM-DD'),from,to)}}/></Form.Item>
    <div className={styles.times}>
      <Form.Item label="Giờ bắt đầu" required><Select value={from} disabled={!date} showSearch options={options.map(item=>({...item,disabled:item.value>='23:45'||Boolean(date?.isSame(dayjs(),'day')&&!dayjs(`${date.format('YYYY-MM-DD')}T${item.value}`).isAfter(dayjs()))}))} onChange={value=>{if(!date)return;const nextEnd=value>=to?dayjs(`${date.format('YYYY-MM-DD')}T${value}`).add(2,'hour'):null;update(date.format('YYYY-MM-DD'),value,nextEnd?(nextEnd.isSame(date,'day')?nextEnd.format('HH:mm'):'23:45'):to)}}/></Form.Item>
      <Form.Item label="Giờ kết thúc" required><Select value={to} disabled={!date} showSearch options={options.map(item=>({...item,disabled:item.value<=from}))} onChange={value=>{if(date)update(date.format('YYYY-MM-DD'),from,value)}}/></Form.Item>
    </div>
    <p className={styles.hint}>Giờ hiển thị theo định dạng 24 giờ, ví dụ 13:00 là 1 giờ chiều.</p>
    {date&&<div className={styles.summary}>Lịch đã chọn: <strong>{from} – {to}, {date.format('DD/MM/YYYY')}</strong></div>}
  </Form>
}
