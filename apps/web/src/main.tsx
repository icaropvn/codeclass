import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LearningScreen } from './features/learning/LearningScreen';
import './styles.css';
import './layouts.css';
import './motion.css';

// Checkout sessions opened before the dedicated return page can still point home.
const url = new URL(window.location.href);
if (
  url.pathname === '/' &&
  ['sucesso', 'cancelada'].includes(url.searchParams.get('assinatura') ?? '')
) {
  url.pathname = '/planos';
  window.history.replaceState(window.history.state, '', url);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LearningScreen />
  </StrictMode>,
);
