import React from 'react';
import { createRoot } from 'react-dom/client';
import HomePage from './app/page.jsx';
import { SessionSummaryDrawer } from './components/SessionSummaryDrawer.jsx';
import { TutorProvider } from './components/TutorProvider.jsx';
import { TutorWidget } from './components/TutorWidget.jsx';
import './app/globals.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TutorProvider>
      <HomePage />
      <TutorWidget />
      <SessionSummaryDrawer />
    </TutorProvider>
  </React.StrictMode>,
);
