import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import './index.css';
import { store } from './redux/store.js';
import { api } from './services/api.js';

// The free servers of the public website sleep when nobody visits: wake them while the first page is read.
if (import.meta.env.PROD) api.get('/health').catch(() => {});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
