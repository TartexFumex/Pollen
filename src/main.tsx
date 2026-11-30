import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { resolveLang, setLang } from './i18n';
import { listenForInstall } from './lib/install';
import { loadSettings } from './lib/storage';
import './styles.css';

listenForInstall();
// Language before the first render (the page title and <html lang> follow it).
setLang(resolveLang(loadSettings().lang));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
