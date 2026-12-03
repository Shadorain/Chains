import { createRoot } from 'react-dom/client';
import { App } from './App';
import { boot } from './state/store';

createRoot(document.getElementById('root')!).render(<App />);
void boot();
