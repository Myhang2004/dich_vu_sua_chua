import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App as AntApp, ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import { AuthProvider } from './features/auth/AuthContext'
import App from './App'
import './styles/global.scss'

createRoot(document.getElementById('root')!).render(
  <StrictMode><ConfigProvider locale={viVN} theme={{ token: { colorPrimary: '#176b52', borderRadius: 10, fontFamily: "Inter, 'Segoe UI', sans-serif" } }}><AntApp><BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter></AntApp></ConfigProvider></StrictMode>,
)
