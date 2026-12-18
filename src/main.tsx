import React from 'react';
import ReactDOM from 'react-dom/client';
const App=React.lazy(()=>import('./App'))
import './styles.css';
import Access from './features/auth/Access';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Access><React.Suspense fallback={<main>Loading workspace…</main>}><App /></React.Suspense></Access></React.StrictMode>);
