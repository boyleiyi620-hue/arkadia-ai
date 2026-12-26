import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App';
import { registerSW } from 'virtual:pwa-register';
import { useStore } from './store/useStore';

let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;

updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    useStore.getState().setUpdateAvailable(true, () => {
      void updateSW?.(true);
    });
  },
  onOfflineReady() {
    console.info('[Arkadia] Çevrimdışı kullanıma hazır.');
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
