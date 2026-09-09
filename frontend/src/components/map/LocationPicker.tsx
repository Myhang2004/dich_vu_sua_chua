import { EnvironmentOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useEffect } from 'react'
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import styles from './LocationPicker.module.scss'

interface Props { latitude?: number; longitude?: number; address: string; onChange: (latitude: number, longitude: number) => void; onLocate: () => void }
const DA_NANG: [number, number] = [16.047079, 108.20623]

function MapInteraction({ position, onChange }: { position?: [number, number]; onChange: Props['onChange'] }) {
  const map = useMap()
  const latitude = position?.[0]
  const longitude = position?.[1]
  useMapEvents({ click(event) { onChange(Number(event.latlng.lat.toFixed(7)), Number(event.latlng.lng.toFixed(7))) } })
  useEffect(() => { if (latitude !== undefined && longitude !== undefined) map.panTo([latitude, longitude]) }, [map, latitude, longitude])
  return position ? <CircleMarker center={position} radius={9} pathOptions={{ color:'#fff',weight:3,fillColor:'#24725a',fillOpacity:1 }} /> : null
}

export function LocationPicker({ latitude, longitude, address, onChange, onLocate }: Props) {
  const position: [number, number] | undefined = latitude !== undefined && longitude !== undefined ? [Number(latitude), Number(longitude)] : undefined
  return <div className={styles.wrapper}>
    <MapContainer className={styles.map} center={position ?? DA_NANG} zoom={13} scrollWheelZoom>
      <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <MapInteraction position={position} onChange={onChange} />
    </MapContainer>
    <div className={styles.toolbar}><div><EnvironmentOutlined /><span>{address || 'Chọn địa chỉ và đánh dấu một điểm trên bản đồ'}</span></div><Button icon={<EnvironmentOutlined />} onClick={onLocate}>Sử dụng vị trí hiện tại</Button></div>
  </div>
}
