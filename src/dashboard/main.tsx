if (typeof (globalThis as { browser?: unknown }).browser !== 'undefined') {
  (globalThis as unknown as { chrome: unknown }).chrome = (globalThis as { browser?: unknown }).browser;
}
import '../dev/mockChrome';
import { resolveLang, setLang } from '../core/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import { App } from './App';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
}

const blockTextClipboard = (event: Event) => {
  if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
  event.preventDefault();
};
document.addEventListener('copy', blockTextClipboard);
document.addEventListener('cut', blockTextClipboard);
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !isEditableTarget(event.target)) {
    event.preventDefault();
  }
});

setLang(resolveLang('auto', navigator.language));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
