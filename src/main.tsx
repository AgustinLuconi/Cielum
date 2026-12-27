import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { keepUpdated } from './lib/update';

keepUpdated();

const WEEK = 7 * 24 * 60 * 60_000;
const client = new QueryClient({ defaultOptions: { queries: { retry: 1, gcTime: WEEK } } });
// Guarda el último pronóstico para poder abrir la app sin conexión
let storage: Storage | undefined;
try { storage = window.localStorage; } catch { /* almacenamiento bloqueado */ }
const persister = createSyncStoragePersister({ storage, key: 'cielum.cache' });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider client={client} persistOptions={{ persister, maxAge: WEEK, buster: '2', dehydrateOptions: { shouldDehydrateQuery: (q) => q.queryKey[0] === 'weather' && q.state.status === 'success' } }}>
      <MotionConfig reducedMotion="user"><App /></MotionConfig>
    </PersistQueryClientProvider>
  </StrictMode>,
);
