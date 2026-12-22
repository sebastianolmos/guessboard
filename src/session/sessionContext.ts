import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { SessionState, SessionStore } from './sessionStore';

export const SessionStoreContext = createContext<SessionStore | null>(null);

export function useSessionStore<T>(selector: (state: SessionState) => T): T {
  const store = useContext(SessionStoreContext);

  if (!store) {
    throw new Error('useSessionStore debe usarse dentro de SessionProvider.');
  }

  return useStore(store, selector);
}
