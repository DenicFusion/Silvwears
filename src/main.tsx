import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initPwaRuntime } from './lib/pwa.ts';

initPwaRuntime();

createRoot(document.getElementById('root')!).render(<App />);
