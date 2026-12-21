import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { Provider } from 'react-redux';
import { initAppTheme } from '../lib/theme';
import { ErrorBoundary } from '../shared-ui/ErrorBoundary';
import { ToastProvider } from '../shared-ui/ToastProvider';
import { AppRouter } from './router';
import { store } from './store';

initAppTheme();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false
    }
  }
});

export function App(): ReactElement {
  return (
    <ErrorBoundary label="Application Root">
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AppRouter />
          </ToastProvider>
        </QueryClientProvider>
      </Provider>
    </ErrorBoundary>
  );
}
