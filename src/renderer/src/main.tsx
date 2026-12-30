import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/700.css';

import React from 'react';
import ReactDOM from 'react-dom/client';
import './i18n';
import './styles/index.css';
import App from './App';
import { FocusOverlayWidget } from './components/FocusOverlayWidget';

const isFocusOverlay =
  new URLSearchParams(window.location.search).get('focusOverlay') === '1';

if (isFocusOverlay) {
  document.documentElement.classList.add('focus-overlay-mode');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isFocusOverlay ? <FocusOverlayWidget /> : <App />}
  </React.StrictMode>
);
