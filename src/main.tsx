import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App';
import { registerSW } from 'virtual:pwa-register';

registerSW({
  immediate: true,
  onNeedRefresh() {
    // Basit otomatik yenileme: yeni SW geldiğinde
    if (confirm('Arkadia güncellendi. Yenilensin mi?')) {
      window.location.reload();
    }
  },
  onOfflineReady() {
    console.info('[Arkadia] Offline hazır.');
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
