import { UserOutlined } from '@ant-design/icons'
import { Avatar } from 'antd'
import { useEffect, useState } from 'react'
import { vettingPortrait } from '../features/technician/technician-vetting.api'
import styles from './TechnicianAvatar.module.scss'

/** Private portrait requests use the same authenticated client as other APIs. */
export function TechnicianAvatar({ avatarUrl, name, size = 64 }: { avatarUrl?: string | null; name?: string; size?: number }) {
  const [image, setImage] = useState<{ source: string; url: string }>()
  const privateImage = Boolean(avatarUrl?.startsWith('/api/v1/technician-vetting/portraits/'))
  useEffect(() => {
    let active = true
    let url: string | undefined
    if (privateImage && avatarUrl) void vettingPortrait(avatarUrl).then(blob => {
      if (!active || !['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) return
      url = URL.createObjectURL(blob)
      setImage({ source: avatarUrl, url })
    }).catch(() => { /* Keep the standard icon when the image is unavailable. */ })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [avatarUrl, privateImage])
  const src = privateImage ? (image && image.source === avatarUrl ? image.url : undefined) : avatarUrl || undefined
  const alt = name ? `Ảnh đại diện ${name}` : 'Ảnh đại diện kỹ thuật viên'
  return <Avatar className={styles.avatar} size={size} shape="circle" src={src} icon={<UserOutlined />} alt={alt} style={{ flexShrink: 0, backgroundColor: '#e8f2ed', color: '#34745a' }} />
}
