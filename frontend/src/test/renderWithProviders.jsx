import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { makeStore } from '../redux/store.js';

export function renderWithProviders(ui, { route = '/', preloadedState } = {}) {
  const store = makeStore(preloadedState);
  return { store, ...render(<Provider store={store}><MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter></Provider>) };
}
