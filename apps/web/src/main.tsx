import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { LearningScreen } from './features/learning/LearningScreen';
import './styles.css';
import './layouts.css';
import './motion.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LearningScreen />
  </StrictMode>,
);
