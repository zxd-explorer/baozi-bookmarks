if (typeof (globalThis as { browser?: unknown }).browser !== 'undefined') {
  (globalThis as unknown as { chrome: unknown }).chrome = (globalThis as { browser?: unknown }).browser;
}
import '../dev/mockChrome';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
