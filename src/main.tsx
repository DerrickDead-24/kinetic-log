import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from '@/App';
import {
  PWA_UPDATE_EVENT,
  type PwaUpdateEventDetail,
} from '@/hooks/usePwaInstall';
import '@/index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<PwaUpdateEventDetail>(PWA_UPDATE_EVENT, {
          detail: { updateSW },
        }),
      );
    }
  },
});

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('No se encontró el elemento raíz #root en el DOM.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
