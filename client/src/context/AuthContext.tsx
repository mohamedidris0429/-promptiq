import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthChange, signInWithGoogle, signOutGoogle, finishRedirectSignIn, type User } from '../lib/auth';
import { useApp } from './AppContext';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useApp();

  useEffect(() => {
    finishRedirectSignIn().catch(() => {});
    const unsub = onAuthChange((u) => {
      setUser(u);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  async function signIn() {
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google sign-in failed:', err);
      const code = String((err as { code?: string })?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        toast('Sign-in was closed before it finished. Try again.', 'info');
      } else {
        toast('Google sign-in did not work. Check your internet connection and try again.', 'error');
      }
    }
  }

  async function signOut() {
    try {
      await signOutGoogle();
    } catch (err) {
      console.error('Sign-out failed:', err);
      toast('Could not sign out. Try again.', 'error');
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
