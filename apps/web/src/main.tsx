import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LearningScreen } from './features/learning/LearningScreen';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LearningScreen />
  </StrictMode>,
);
