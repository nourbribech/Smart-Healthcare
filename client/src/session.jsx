// Who is logged in, shared with every component through React Context.
import { createContext, useContext, useState } from 'react';
import { setToken } from './api.js';

const SessionContext = createContext(null);

// sessionStorage survives a page refresh but is cleared when the tab closes
function loadSession() {
  const saved = JSON.parse(sessionStorage.getItem('session') ?? 'null');
  if (saved) setToken(saved.token);
  return saved;
}

export function SessionProvider({ children }) {
  const [session, setSession] = useState(loadSession);

  const signIn = s => {
    setToken(s.token);
    sessionStorage.setItem('session', JSON.stringify(s));
    setSession(s);
  };
  const signOut = () => {
    setToken(null);
    sessionStorage.removeItem('session');
    setSession(null);
  };

  return (
    <SessionContext.Provider value={{ session, signIn, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);