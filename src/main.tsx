import Database from './persistence/Database'
import React from 'react';
import ReactDOM from 'react-dom/client';
const App=React.lazy(()=>import('./App'))
import './styles.css';
import Access from './features/auth/Access';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Access><Database><React.Suspense fallback={<main>Loading workspace…</main>}><App /></React.Suspense></Database></Access></React.StrictMode>);
