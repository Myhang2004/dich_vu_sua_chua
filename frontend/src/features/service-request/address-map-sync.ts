import {daNangDistricts} from '../../data/da-nang-locations'
export interface AddressFields{city?:string;district?:string;ward?:string;addressLine?:string;latitude?:number;longitude?:number}
export interface GeocodedLocation{latitude:number;longitude:number;label:string;district:string;ward:string;street:string;houseNumber:string}
export const addressText=(v:AddressFields)=>[v.addressLine,v.ward,v.district,v.city].filter(Boolean).join(', ')
const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
export const areaName=(text:string)=>normalize(text).replace(/^(phuong|xa|quan|huyen|ward|district)\s+/,'').replace(/\s+(ward|district)$/,'').trim()
export function keepSelectedPin(manual:boolean,fields:AddressFields){return manual&&Number.isFinite(fields.latitude)&&Number.isFinite(fields.longitude)}
export function reverseAddress(item:GeocodedLocation,current:AddressFields):Partial<AddressFields>{
  const labelAreas=item.label.split(',').map(areaName)
  const explicitDistrict=daNangDistricts.find(d=>areaName(item.district)===areaName(d.value))
  const labelDistricts=daNangDistricts.filter(d=>labelAreas.includes(areaName(d.value)))
  const district=explicitDistrict??(labelDistricts.length===1?labelDistricts[0]:undefined)
  // Photon may put a ward in `district` after administrative boundary changes.
  // Match exact known names, then derive the parent from our service-area catalogue.
  const wardNames=[item.ward,...(explicitDistrict?[]:[item.district])].map(areaName).filter(Boolean)
  const matchingWards=daNangDistricts.flatMap(d=>d.wards.filter(w=>wardNames.includes(areaName(w.value))).map(w=>({district:d.value,ward:w.value})))
  const knownWard=district?matchingWards.find(w=>w.district===district.value):(matchingWards.length===1?matchingWards[0]:undefined)
  const result:Partial<AddressFields>={city:'Đà Nẵng',district:district?.value??knownWard?.district,ward:knownWard?.ward}
  // A road-only result must never erase a house number already entered by the customer.
  if(item.street&&item.houseNumber)result.addressLine=`${item.houseNumber} ${item.street}`
  else if(!current.addressLine?.trim()&&item.street)result.addressLine=item.street
  return result
}
