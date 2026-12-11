import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import './src/index.css';
import {App} from '@/app';
import {Splash} from '@/components/splash';

createRoot(document.getElementById('root')).render(<StrictMode><App /><Splash /></StrictMode>);
