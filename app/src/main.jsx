import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './index.css'
import App from './App.jsx'
import Instalar from './components/Instalar.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <Instalar />
  </StrictMode>,
)

// Necessário para o navegador oferecer a instalação (só no site publicado).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}))
}
