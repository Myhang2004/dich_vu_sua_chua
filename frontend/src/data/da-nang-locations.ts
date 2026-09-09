export interface WardOption { value: string; label: string }
export interface DistrictOption { value: string; label: string; wards: WardOption[] }

export const cityOptions = [{ value: 'Đà Nẵng', label: 'Đà Nẵng' }]

export const daNangDistricts: DistrictOption[] = [
  { value: 'Hải Châu', label: 'Hải Châu', wards: ['Hải Châu','Hòa Cường','Hòa Thuận','Phước Ninh','Thạch Thang','Thanh Bình'].map(value => ({ value, label: value })) },
  { value: 'Thanh Khê', label: 'Thanh Khê', wards: ['An Khê','Chính Gián','Hòa Khê','Tam Thuận','Tân Chính','Thạc Gián','Vĩnh Trung','Xuân Hà'].map(value => ({ value, label: value })) },
  { value: 'Sơn Trà', label: 'Sơn Trà', wards: ['An Hải Bắc','An Hải Đông','An Hải Tây','Mân Thái','Nại Hiên Đông','Phước Mỹ','Thọ Quang'].map(value => ({ value, label: value })) },
  { value: 'Ngũ Hành Sơn', label: 'Ngũ Hành Sơn', wards: ['Hòa Hải','Hòa Quý','Khuê Mỹ','Mỹ An'].map(value => ({ value, label: value })) },
  { value: 'Liên Chiểu', label: 'Liên Chiểu', wards: ['Hòa Hiệp Bắc','Hòa Hiệp Nam','Hòa Khánh Bắc','Hòa Khánh Nam','Hòa Minh'].map(value => ({ value, label: value })) },
  { value: 'Cẩm Lệ', label: 'Cẩm Lệ', wards: ['Hòa An','Hòa Phát','Hòa Thọ Đông','Hòa Thọ Tây','Hòa Xuân','Khuê Trung'].map(value => ({ value, label: value })) },
  { value: 'Hòa Vang', label: 'Hòa Vang', wards: ['Hòa Bắc','Hòa Châu','Hòa Khương','Hòa Liên','Hòa Nhơn','Hòa Ninh','Hòa Phong','Hòa Phú','Hòa Phước','Hòa Sơn','Hòa Tiến'].map(value => ({ value, label: value })) },
]

export const timeSlotOptions = [
  { value: '08:00-10:00', label: '08:00 – 10:00' },
  { value: '10:00-12:00', label: '10:00 – 12:00' },
  { value: '13:00-15:00', label: '13:00 – 15:00' },
  { value: '15:00-17:00', label: '15:00 – 17:00' },
  { value: '17:00-19:00', label: '17:00 – 19:00' },
]
