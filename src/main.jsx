import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { routerBasename } from './utils/baseUrl.js';
import './index.css';

const UndergroundBaseball = lazy(() => import('./features/simulation/UndergroundBaseball'));

// Same theme keys as the MLB app, so a visitor's saved theme carries over.
// Dark is the default.
try {
  const storedTheme = localStorage.getItem('mlb-theme') === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = storedTheme;
  document.documentElement.classList.toggle('dark', storedTheme === 'dark');
  document.body.classList.toggle('theme-light', storedTheme === 'light');
  document.body.classList.toggle('theme-dark', storedTheme === 'dark');
  const color = localStorage.getItem('mlb-theme-color');
  if (color) document.documentElement.dataset.themeColor = color;
} catch {
  document.documentElement.classList.add('dark');
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={routerBasename()}>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<UndergroundBaseball />} />
          <Route path="/simulator" element={<UndergroundBaseball />} />
          <Route path="*" element={<UndergroundBaseball />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </React.StrictMode>,
);
