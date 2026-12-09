import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import { App } from './App';
import { registerOffline } from './offline';
import './styles.css';

declare global {
  const __STUDIO__: boolean;
  interface Window { __yikeDismissStartup?: () => void }
}

const Studio = __STUDIO__ ? lazy(() => import('./studio/Studio')) : null;
const studioRequested = __STUDIO__ && new URLSearchParams(location.search).has('studio');
if (!studioRequested) registerOffline();
function loadHeadingFont() {
  void import('@fontsource/noto-serif-sc/600.css').catch(() => {});
}
function dismissStartupSplash() {
  window.__yikeDismissStartup?.();
}
if (studioRequested) loadHeadingFont();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {Studio && studioRequested
      ? <Suspense fallback={<div className="standalone-loading" role="status">正在打开管理台…</div>}><Studio /></Suspense>
      : <App loadHeadingFont={loadHeadingFont} onStartupReady={dismissStartupSplash} />}
  </StrictMode>,
);
