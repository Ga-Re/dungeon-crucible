import './zodSetup';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/theme.css';
import { I18nProvider } from './i18n/i18n';
import { App } from './app/App';
import { applySkin, readSkin } from './app/skin';
import { deviceStorage } from './app/deviceStorage';

// The theme before the first paint.
applySkin(readSkin(deviceStorage()), deviceStorage());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
);
