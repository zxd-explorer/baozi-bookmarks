import '../browser-alias';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../dev/mockChrome';
import '../index.css';
import { Popup } from './Popup';

document.documentElement.style.width = '320px';
document.body.style.width = '320px';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
