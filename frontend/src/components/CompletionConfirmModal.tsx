import {FileDoneOutlined, InfoCircleOutlined} from '@ant-design/icons'
import {Input, Modal} from 'antd'
import styles from './CompletionConfirmModal.module.scss'

interface CompletionConfirmModalProps {
  open: boolean
  busy: boolean
  feedback: string
  onFeedbackChange(value: string): void
  onCancel(): void
  onConfirm(): void | Promise<void>
}

export function CompletionConfirmModal({open, busy, feedback, onFeedbackChange, onCancel, onConfirm}: CompletionConfirmModalProps) {
  return <Modal
    open={open}
    className={styles.dialog}
    width={440}
    centered
    title={<div className={styles.heading}>
      <span className={styles.icon}><FileDoneOutlined/></span>
      <h2>Xác nhận hoàn thành sửa chữa</h2>
      <p>Vui lòng kiểm tra thiết bị trước khi xác nhận kết quả sửa chữa.</p>
    </div>}
    okText="Xác nhận hoàn thành"
    cancelText="Kiểm tra lại"
    confirmLoading={busy}
    onCancel={onCancel}
    onOk={onConfirm}
    footer={(_, {OkBtn, CancelBtn}) => <div className={styles.actions}><CancelBtn/><OkBtn/></div>}
  >
    <label className={styles.label} htmlFor="completion-customer-feedback">Phản hồi sau sửa chữa <span>(Tùy chọn)</span></label>
    <Input.TextArea
      id="completion-customer-feedback"
      className={styles.feedback}
      rows={3}
      maxLength={2000}
      value={feedback}
      onChange={event => onFeedbackChange(event.target.value)}
      placeholder="Chia sẻ tình trạng thiết bị sau khi sửa chữa..."
    />
    <p className={styles.notice}><InfoCircleOutlined/><span>Sau khi xác nhận, bạn sẽ chuyển sang bước thanh toán dịch vụ.</span></p>
  </Modal>
}
