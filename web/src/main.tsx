import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { boot } from './state/store';

// The development build (bun run dev) runs under StrictMode, so impure renders and effects that don't clean up show.
createRoot(document.getElementById('root')!).render(process.env.NODE_ENV === 'production' ? <App /> : <StrictMode><App /></StrictMode>);
void boot();
