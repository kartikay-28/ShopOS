import './index.css';
import './features/labels/labels.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="p-4">ShopOS</main>
  </StrictMode>,
);
