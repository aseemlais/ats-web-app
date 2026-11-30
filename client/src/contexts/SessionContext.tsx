import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import { apiFetch } from '@/lib/api';
import { supabase, initialAuthCallback } from '@/lib/supabase';
import { clearAllAtsDrafts } from '@/lib/ats-storage';
import type { ClientSession } from '@chat-template/auth';

export type EmailVerificationStatus = 'idle' | 'verifying' | 'verified' | 'error';

interface SessionContextType {
  session: ClientSession | null;
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  emailVerificationStatus: EmailVerificationStatus;
  emailVerificationError: string | null;
  clearEmailVerificationStatus: () => void;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [emailVerificationStatus, setEmailVerificationStatus] =
    useState<EmailVerificationStatus>(
      initialAuthCallback.type === 'verification' ? 'verifying' : 'idle',
    );
  const [emailVerificationError, setEmailVerificationError] = useState<string | null>(
    null,
  );
  const initialFetchDone = useRef(false);
  const handlingVerificationRef = useRef(
    initialAuthCallback.type === 'verification',
  );
  const verificationHandledOnceRef = useRef(false);

  const fetchSession = useCallback(async (showLoading = false) => {
    try {
      if (showLoading || !initialFetchDone.current) {
        setLoading(true);
      }
      setError(null);
      const response = await apiFetch('/api/session');

      if (!response.ok) {
        throw new Error('Failed to fetch session');
      }

      const data = (await response.json()) as ClientSession;
      setSession(data);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Unknown error'));
      setSession(null);
    } finally {
      initialFetchDone.current = true;
      setLoading(false);
    }
  }, []);

  const clearEmailVerificationStatus = useCallback(() => {
    setEmailVerificationStatus('idle');
    setEmailVerificationError(null);
  }, []);

  useEffect(() => {
    const completeEmailVerificationSignOut = async () => {
      if (verificationHandledOnceRef.current) return;
      verificationHandledOnceRef.current = true;
      handlingVerificationRef.current = true;
      setLoading(true);

      try {
        if (initialAuthCallback.error) {
          setEmailVerificationStatus('error');
          setEmailVerificationError(
            initialAuthCallback.errorDescription ||
              'Email verification link is invalid or has expired. Please sign up again or request a new link.',
          );
          setSession(null);
          return;
        }

        // Wait for Supabase client to finish any URL token/code exchange
        // so the user's email is confirmed on the backend before signing out.
        await supabase.auth.getSession().catch(() => {});

        // Immediately sign out of the auto-created verification session
        await supabase.auth.signOut().catch(() => {});

        // Clear any cached draft or profile state
        clearAllAtsDrafts();
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem('dp_profile_name');
        }

        setSession(null);
        setEmailVerificationStatus('verified');
        setEmailVerificationError(null);
      } finally {
        if (typeof window !== 'undefined') {
          try {
            window.history.replaceState(null, '', '/login');
          } catch {
            // Ignore history errors
          }
        }
        handlingVerificationRef.current = false;
        initialFetchDone.current = true;
        setLoading(false);
      }
    };

    if (initialAuthCallback.type === 'verification') {
      completeEmailVerificationSignOut();
    } else {
      // Initial fetch on application boot
      fetchSession(true);
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, _currentSession) => {
      if (handlingVerificationRef.current) {
        return;
      }

      if (event === 'SIGNED_OUT') {
        setSession(null);
        setLoading(false);
        return;
      }

      // On TOKEN_REFRESHED, USER_UPDATED, or re-focus, silently revalidate
      // without setting loading: true to prevent unmounting child pages.
      fetchSession(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchSession]);

  return (
    <SessionContext.Provider
      value={{
        session,
        loading,
        error,
        refetch: async () => fetchSession(false),
        emailVerificationStatus,
        emailVerificationError,
        clearEmailVerificationStatus,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (context === undefined) {
    throw new Error('useSession must be used within a SessionProvider');
  }
  return context;
}
