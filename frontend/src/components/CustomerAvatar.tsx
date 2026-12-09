import { Avatar, App, Button, Upload } from 'antd'
import { UploadOutlined } from '@ant-design/icons'
import { useEffect, useState } from 'react'
import { http, apiErrorMessage } from '../api/http'
import type { ApiSuccess } from '../types/api'

export function CustomerAvatar({avatarUrl, name, size=64}: {avatarUrl?:string|null;name:string;size?:number}) {
  const [image,setImage]=useState<{source:string;url:string}>()
  useEffect(()=>{
    let active=true, url:string|undefined
    if(avatarUrl?.startsWith('/api/v1/customer-portraits/')) {
      void http.get<Blob>(avatarUrl.slice('/api/v1'.length),{responseType:'blob'}).then(({data})=>{
        if(!active||!['image/jpeg','image/png','image/webp'].includes(data.type))return
        url=URL.createObjectURL(data);setImage({source:avatarUrl,url})
      }).catch(()=>{})
    }
    return()=>{active=false;if(url)URL.revokeObjectURL(url)}
  },[avatarUrl])
  return <Avatar size={size} src={image?.source===avatarUrl?image?.url:undefined} alt={'Ảnh đại diện '+name} style={{flexShrink:0,background:'#e8f2ed',color:'#34745a'}}>{name.trim().charAt(0).toUpperCase()}</Avatar>
}

export function CustomerAvatarUpload({owner,onSaved}: {owner?:string;onSaved:(url:string)=>void}) {
  const [busy,setBusy]=useState(false)
  const {message}=App.useApp()
  return <Upload accept="image/jpeg,image/png,image/webp" showUploadList={false} disabled={busy} beforeUpload={file=>{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){void message.warning('Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB');return Upload.LIST_IGNORE}
    const form=new FormData();form.set('image',file);setBusy(true)
    void http.post<ApiSuccess<{avatarUrl:string}>>(owner?`/customer-portraits/admin/${owner}`:'/customer-portraits/me',form,{timeout:30000})
      .then(({data})=>{onSaved(data.data.avatarUrl);void message.success('Đã lưu ảnh đại diện')})
      .catch(error=>{void message.error(apiErrorMessage(error))}).finally(()=>setBusy(false))
    return false
  }}><Button icon={<UploadOutlined/>} loading={busy}>Thay ảnh đại diện</Button></Upload>
}
