import { registerRootComponent } from 'expo';
import App from './App';
// Browser-only demo build: run the stand-in backend inside the page (see demo-backend.js).
if (process.env.EXPO_PUBLIC_DEMO === '1') require('./demo-backend');
registerRootComponent(App);
