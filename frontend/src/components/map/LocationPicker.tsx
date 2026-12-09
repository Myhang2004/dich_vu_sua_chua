import { EnvironmentOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useEffect, useState } from 'react'
import { Marker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import {divIcon} from 'leaflet'
import styles from './LocationPicker.module.scss'

interface Props { latitude?: number; longitude?: number; address: string; positionConfirmed?: boolean; onChange: (latitude: number, longitude: number) => void; onLocate: () => void }
const DA_NANG: [number, number] = [16.047079, 108.20623]
const pin=divIcon({className:'fixlink-location-pin',html:'<span style="display:block;width:22px;height:22px;border:3px solid white;border-radius:50%;background:#24725a;box-shadow:0 2px 8px #0005;box-sizing:border-box"></span>',iconSize:[22,22],iconAnchor:[11,11]})

function MapInteraction({ position, onChange, enabled }: { position?: [number, number]; onChange: Props['onChange']; enabled: boolean }) {
  const map = useMap()
  const latitude = position?.[0]
  const longitude = position?.[1]
  useMapEvents({ click(event) { if (enabled) onChange(Number(event.latlng.lat.toFixed(7)), Number(event.latlng.lng.toFixed(7))) } })
  useEffect(() => { if (latitude !== undefined && longitude !== undefined) map.setView([latitude, longitude],Math.max(map.getZoom(),16)) }, [map, latitude, longitude])
  return position ? <Marker position={position} icon={pin} draggable={enabled} title="Kéo ghim để điều chỉnh vị trí sửa chữa" eventHandlers={{dragend(event){const point=event.target.getLatLng();onChange(Number(point.lat.toFixed(7)),Number(point.lng.toFixed(7)))}}}/> : null
}

export function LocationPicker({ latitude, longitude, address, positionConfirmed = true, onChange, onLocate }: Props) {
  const [tileSource, setTileSource] = useState<'osm' | 'osm-hot'>('osm')
  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const position: [number, number] | undefined = positionConfirmed && latitude !== undefined && longitude !== undefined ? [Number(latitude), Number(longitude)] : undefined
  const retry = () => { setTileSource(source => source === 'osm' ? 'osm-hot' : 'osm'); setMapStatus('loading') }
  return <div className={styles.wrapper}>
    <MapContainer className={styles.map} center={position ?? DA_NANG} zoom={13} scrollWheelZoom>
      <TileLayer key={tileSource} attribution='&copy; OpenStreetMap contributors, Tiles style by HOT' url={tileSource === 'osm' ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' : 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png'} eventHandlers={{ load: () => setMapStatus('ready'), tileerror: () => { if (tileSource === 'osm') { setTileSource('osm-hot'); setMapStatus('loading') } else setMapStatus('failed') } }} />
      <MapInteraction position={position} onChange={onChange} enabled={mapStatus === 'ready'} />
    </MapContainer>
    {mapStatus === 'loading' && <div className={styles.mapState}>Đang tải bản đồ…</div>}
    {mapStatus === 'failed' && <div className={`${styles.mapState} ${styles.mapError}`}><WarningOutlined /><span>Không thể tải nền bản đồ. Hãy kiểm tra kết nối Internet rồi thử lại.</span><Button size="small" icon={<ReloadOutlined />} onClick={retry}>Tải lại</Button></div>}
    <div className={styles.toolbar}><div><EnvironmentOutlined /><span>{address ? `${positionConfirmed ? '' : 'Địa chỉ cần tìm (chưa xác nhận ghim): '}${address}` : 'Chọn địa chỉ và đánh dấu một điểm trên bản đồ'}</span></div><Button icon={<EnvironmentOutlined />} onClick={onLocate}>Sử dụng vị trí hiện tại</Button></div>
  </div>
}
