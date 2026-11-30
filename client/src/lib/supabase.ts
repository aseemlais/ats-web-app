import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env =
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env
    : (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

const supabaseUrl = env?.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY || 'placeholder-anon-key';

if (!env?.VITE_SUPABASE_URL || !env?.VITE_SUPABASE_ANON_KEY) {
  if (typeof window !== 'undefined') {
    console.warn(
      '[Supabase Client] Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. ' +
      'Please set these environment variables in your client configuration.'
    );
  }
}

export type InitialAuthCallbackType = 'verification' | 'recovery' | null;

export interface InitialAuthCallbackInfo {
  type: InitialAuthCallbackType;
  error: string | null;
  errorDescription: string | null;
}

/**
 * Capture auth callback parameters synchronously at module load time,
 * before supabase-js's `detectSessionInUrl` strips hash/query params.
 */
function captureInitialAuthCallback(): InitialAuthCallbackInfo {
  if (typeof window === 'undefined') {
    return { type: null, error: null, errorDescription: null };
  }

  const pathname = window.location.pathname || '';
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));

  const typeParam = hashParams.get('type') || searchParams.get('type');
  const error = hashParams.get('error') || searchParams.get('error') || hashParams.get('error_code') || searchParams.get('error_code');
  const rawDesc = hashParams.get('error_description') || searchParams.get('error_description');
  const errorDescription = rawDesc ? decodeURIComponent(rawDesc.replace(/\+/g, ' ')) : null;

  if (typeParam === 'recovery' || pathname === '/reset-password') {
    return { type: 'recovery', error, errorDescription };
  }

  if (
    typeParam === 'signup' ||
    typeParam === 'email' ||
    searchParams.get('verified') === '1' ||
    searchParams.get('verified') === 'true'
  ) {
    return { type: 'verification', error, errorDescription };
  }

  const hasCode = Boolean(searchParams.get('code') || hashParams.get('code'));
  const hasAccessToken = Boolean(hashParams.get('access_token') || searchParams.get('access_token'));
  if ((hasCode || hasAccessToken) && (pathname === '/' || pathname === '/login')) {
    return { type: 'verification', error, errorDescription };
  }

  return { type: null, error, errorDescription };
}

export const initialAuthCallback: InitialAuthCallbackInfo = captureInitialAuthCallback();

/**
 * Shared Supabase browser client for authentication and session management.
 * Preserves session in localStorage via standard Supabase Auth storage.
 */
export const supabase: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
