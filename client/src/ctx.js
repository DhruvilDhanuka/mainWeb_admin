import { createContext, useContext } from 'react';
export const Ctx = createContext(null);
/** The signed-in user, the content schema, and a toast() for short confirmations. */
export const useAdmin = () => useContext(Ctx);
