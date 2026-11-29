import {useCallback,useEffect,useRef,useState} from 'react'
import {http,apiErrorMessage} from '../../api/http'
import type {ApiSuccess} from '../../types/api'
import {addressText,reverseAddress,keepSelectedPin,type AddressFields,type GeocodedLocation} from './address-map-sync'
import {isWithinDaNang,DA_NANG_LOCATION_ERROR} from '../../data/da-nang-location-bounds'

export function useAddressMapSync(getFields:()=>AddressFields,apply:(fields:Partial<AddressFields>)=>void){
  const [status,setStatus]=useState<'idle'|'syncing'|'ready'|'manual'|'needs-pin'>('idle')
  const [hint,setHint]=useState('')
  const [choices,setChoices]=useState<GeocodedLocation[]>([])
  const [pinSelected,setPinSelected]=useState(false)
  const manualPin=useRef(false)
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),generation=useRef(0)
  const gps=useRef(0)
  const callbacks=useRef({getFields,apply})
  useEffect(()=>{callbacks.current={getFields,apply}},[getFields,apply])
  const cancel=useCallback(()=>{++generation.current;++gps.current;if(timer.current)clearTimeout(timer.current)},[])
  useEffect(()=>()=>cancel(),[cancel])
  const find=useCallback(async(version:number)=>{
    const fields=callbacks.current.getFields()
    if(!fields.district||!fields.ward||!fields.addressLine||fields.addressLine.trim().length<5){setStatus('needs-pin');setHint('Nhập đủ quận/huyện, phường/xã và số nhà, tên đường để bản đồ tự tìm vị trí.');return}
    try{
      const {data}=await http.get<ApiSuccess<GeocodedLocation[]>>('/locations/search',{params:{q:addressText(fields)}})
      if(version!==generation.current)return
      if(data.data.length===1){const item=data.data[0];callbacks.current.apply({latitude:item.latitude,longitude:item.longitude});setStatus('ready');setHint('Đã tìm vị trí theo địa chỉ. Bạn có thể kéo ghim để điều chỉnh chính xác hơn.')}
      else{setChoices(data.data);setStatus('needs-pin');setHint(data.data.length?'Có nhiều vị trí gần đúng. Chọn một kết quả hoặc đặt ghim thủ công.':'Không tìm thấy địa chỉ. Dữ liệu đã nhập được giữ nguyên; hãy đặt ghim thủ công.')}
    }catch(e){if(version===generation.current){setStatus('needs-pin');setHint(apiErrorMessage(e))}}
  },[])
  const addressChanged=useCallback(()=>{cancel();setChoices([]);if(keepSelectedPin(manualPin.current,callbacks.current.getFields())){setStatus('manual');setHint('Đã giữ nguyên vị trí trên bản đồ. Vui lòng hoàn thiện và kiểm tra địa chỉ phía trên cho đúng với ghim.');return}setStatus('syncing');setHint('Địa chỉ đã thay đổi, đang cập nhật vị trí…');const version=generation.current;timer.current=setTimeout(()=>void find(version),1200)},[cancel,find])
  const searchAddress=useCallback(()=>{manualPin.current=false;setPinSelected(false);addressChanged()},[addressChanged])
  const choose=useCallback((item:GeocodedLocation)=>{cancel();manualPin.current=false;setPinSelected(false);callbacks.current.apply({latitude:item.latitude,longitude:item.longitude});setChoices([]);setStatus('ready');setHint('Đã đặt ghim theo kết quả đã chọn. Kiểm tra lại vị trí trước khi tiếp tục.')},[cancel])
  const positionChanged=useCallback((latitude:number,longitude:number)=>{
    cancel();setChoices([])
    if(!isWithinDaNang(latitude,longitude)){setStatus('needs-pin');setHint(DA_NANG_LOCATION_ERROR);return}
    manualPin.current=true;setPinSelected(true)
    callbacks.current.apply({latitude,longitude});setStatus('syncing');setHint('Đang xác định địa chỉ tại ghim…')
    const version=generation.current
    // Debounce consecutive drags/clicks; applying form values does not trigger a forward lookup.
    timer.current=setTimeout(async()=>{
      try{
        const {data}=await http.get<ApiSuccess<GeocodedLocation[]>>('/locations/reverse',{params:{latitude,longitude}})
        if(version!==generation.current)return
        const item=data.data[0]
        if(item){const current=callbacks.current.getFields();const fields=reverseAddress(item,current);callbacks.current.apply(fields);setStatus('manual');setHint(fields.district&&fields.ward?`Đã điền ${fields.ward}, ${fields.district} theo ghim. ${fields.addressLine||current.addressLine?'Vui lòng kiểm tra lại số nhà, tên đường.':'Chưa xác định được số nhà, tên đường; vui lòng bổ sung phía trên.'}`:'Đã xác định vị trí trên bản đồ. Hệ thống chưa xác định đầy đủ quận/phường tương ứng. Vui lòng bổ sung địa chỉ phía trên; ghim sẽ được giữ nguyên.')}
        else{setStatus('manual');setHint('Đã xác định vị trí trên bản đồ. Chưa tìm được địa chỉ tương ứng; vui lòng bổ sung địa chỉ phía trên. Ghim được giữ nguyên.')}
      }catch(e){if(version===generation.current){setStatus('manual');setHint(`${apiErrorMessage(e)} Vị trí bạn vừa đặt vẫn được giữ lại.`)}}
    },1200)
  },[cancel])
  const locate=useCallback(()=>{
    if(!navigator.geolocation){setHint('Trình duyệt không hỗ trợ định vị. Bạn vẫn có thể nhập địa chỉ.');return}
    cancel();const version=gps.current;setStatus('syncing');setHint('Đang lấy vị trí hiện tại…')
    navigator.geolocation.getCurrentPosition(p=>{if(version===gps.current)positionChanged(Number(p.coords.latitude.toFixed(7)),Number(p.coords.longitude.toFixed(7)))},()=>{if(version===gps.current){setStatus('needs-pin');setHint('Không lấy được GPS hoặc quyền định vị bị từ chối. Bạn vẫn có thể nhập địa chỉ hoặc đặt ghim trên bản đồ.')}},{enableHighAccuracy:true,timeout:10000})
  },[cancel,positionChanged])
  return {status,hint,choices,pinSelected,searchAddress,addressChanged,choose,positionChanged,locate,ready:status==='ready'||status==='manual'}
}
