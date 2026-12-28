import '@fontsource-variable/anek-latin/wdth.css';
import './index.css';
import './features/labels/labels.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
