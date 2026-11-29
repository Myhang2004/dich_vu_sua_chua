import {Button,Form,Input,InputNumber,Select} from 'antd'
import {DeleteOutlined,LockOutlined,PlusCircleOutlined,PlusOutlined} from '@ant-design/icons'
import type {CreateQuotationInput} from '../features/quotation/quotation.api'
import styles from './QuotationEditorFields.module.scss'

const value=(input:unknown)=>Number.isFinite(Number(input))?Number(input):0
const money=(amount:number)=>`${amount.toLocaleString('vi-VN',{maximumFractionDigits:2})}đ`
export function QuotationEditorFields({inspectionFee,noteInitiallyOpen=false}:{inspectionFee:string|number;noteInitiallyOpen?:boolean}){
  const form=Form.useFormInstance<CreateQuotationInput>()
  const items=Form.useWatch('items',form) as CreateQuotationInput['items']|undefined
  const additionalCost=Form.useWatch('additionalCost',form)
  const fee=value(inspectionFee)
  const total=fee+value(additionalCost)+(items??[]).reduce((sum,item)=>sum+value(item?.quantity)*value(item?.unitPrice),0)
  return <div className={styles.editor}>
    <div className={styles.diagnostic}>
      <Form.Item name="diagnosis" label="Kết luận kiểm tra" rules={[{required:true,min:10,message:'Nhập kết luận ít nhất 10 ký tự'}]}><Input.TextArea rows={3} placeholder="Nguyên nhân, tình trạng thiết bị..."/></Form.Item>
      <Form.Item name="recommendedSolution" label="Phương án sửa chữa" rules={[{required:true,min:10,message:'Nhập phương án ít nhất 10 ký tự'}]}><Input.TextArea rows={3} placeholder="Phương án xử lý đề xuất..."/></Form.Item>
    </div>
    <Form.List name="items">{(fields,{add,remove})=><>
      <div className={styles.itemsHeading}><h3>Hạng mục báo giá</h3><Button size="small" icon={<PlusOutlined/>} onClick={()=>add({itemType:'PART',quantity:1,unit:'cái',unitPrice:0})}>Thêm hạng mục</Button></div>
      <div className={styles.itemsBox}>
        {fields.length>0&&<div className={styles.columnHead} aria-hidden="true"><span>Hạng mục</span><span>SL</span><span>ĐVT</span><span>Đơn giá</span><span/></div>}
        {fields.map(field=><div className={styles.item} key={field.key}>
          <div className={styles.itemInputs}>
            <Form.Item className={styles.nameField} name={[field.name,'name']} rules={[{required:true,whitespace:true,message:'Vui lòng nhập tên linh kiện hoặc dịch vụ'},{validator:(_,input)=>!input||input.trim().length>=2?Promise.resolve():Promise.reject(new Error('Tên linh kiện hoặc dịch vụ cần ít nhất 2 ký tự'))}]}><Input aria-label={`Tên hạng mục ${field.name+1}`} placeholder="Tên linh kiện / dịch vụ" maxLength={200}/></Form.Item>
            <Form.Item name={[field.name,'quantity']} rules={[{required:true}]}><InputNumber aria-label={`Số lượng hạng mục ${field.name+1}`} min={0.01} placeholder="SL"/></Form.Item>
            <Form.Item name={[field.name,'unit']} rules={[{required:true}]}><Input aria-label={`Đơn vị tính hạng mục ${field.name+1}`} placeholder="ĐVT"/></Form.Item>
            <Form.Item className={styles.priceField} name={[field.name,'unitPrice']} rules={[{required:true}]}><InputNumber aria-label={`Đơn giá hạng mục ${field.name+1}`} min={0} step={1000} placeholder="Đơn giá"/></Form.Item>
            <Button className={styles.deleteButton} danger type="text" aria-label={`Xóa hạng mục ${field.name+1}`} icon={<DeleteOutlined/>} onClick={()=>remove(field.name)}/>
          </div>
          <div className={styles.itemMeta}><Form.Item name={[field.name,'itemType']} rules={[{required:true}]}><Select aria-label={`Loại hạng mục ${field.name+1}`} size="small" variant="borderless" options={[{value:'PART',label:'Linh kiện'},{value:'SERVICE',label:'Dịch vụ'},{value:'OTHER',label:'Khác'}]}/></Form.Item><span>Thành tiền: <strong>{money(value(items?.[field.name]?.quantity)*value(items?.[field.name]?.unitPrice))}</strong></span></div>
        </div>)}
        {!fields.length&&<p className={styles.noItems}>Chưa có hạng mục bổ sung. Bạn có thể thêm linh kiện hoặc dịch vụ cần thực hiện.</p>}
      </div>
    </>}</Form.List>
    <div className={styles.fixedCosts}><div className={styles.feeRow}><span><LockOutlined/> Phí kiểm tra</span><strong>{money(fee)}</strong></div><div className={styles.otherRow}><span><PlusCircleOutlined/> Chi phí khác</span><Form.Item name="additionalCost" rules={[{required:true}]}><InputNumber aria-label="Chi phí khác" min={0} step={10000} suffix="đ"/></Form.Item></div></div>
    <details className={styles.notes} open={noteInitiallyOpen||undefined}><summary><PlusOutlined/> Thêm ghi chú <span>(Tùy chọn)</span></summary><Form.Item name="note"><Input.TextArea aria-label="Ghi chú báo giá" rows={2} maxLength={2000} placeholder="Ghi chú thêm cho khách hàng..."/></Form.Item></details>
    <div className={styles.total} aria-live="polite"><div><strong>Tổng báo giá</strong><span>Đã bao gồm phí kiểm tra</span></div><b>{money(total)}</b></div>
    <p className={styles.notice}>Phí kiểm tra giữ nguyên. Công sửa chữa phát sinh thêm ở hạng mục dịch vụ. Tổng tiền được hệ thống tính lại trước khi gửi.</p>
  </div>
}
