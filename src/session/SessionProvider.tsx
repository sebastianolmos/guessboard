import type { ReactNode } from 'react';
import { SessionStoreContext } from './sessionContext';
import type { SessionStore } from './sessionStore';

interface SessionProviderProps {
  store: SessionStore;
  children: ReactNode;
}

export function SessionProvider({ store, children }: SessionProviderProps) {
  return (
    <SessionStoreContext.Provider value={store}>
      {children}
    </SessionStoreContext.Provider>
  );
}
