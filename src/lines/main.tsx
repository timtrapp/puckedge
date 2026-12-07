import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import '../index.css';
import './lines.css';
import LinesApp from './LinesApp';

const rootEl = document.getElementById('lines-root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <LinesApp />
      <Analytics />
    </StrictMode>
  );
}
