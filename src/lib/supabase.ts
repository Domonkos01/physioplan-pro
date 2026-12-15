import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Optional Supabase client. When `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are missing,
 * malformed or still contain placeholder values, `supabase` is `null` and the app runs in
 * LocalStorage-only mode. Nothing in this module throws at runtime.
 */
export function resolveSupabaseConfig(env: { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string }): { url: string; anonKey: string } | null {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  if (!url || !anonKey || /your[-_]|placeholder|example|<|>/i.test(`${url} ${anonKey}`)) return null;
  try {
    const parsed = new URL(url);
    // Plain HTTP is only acceptable for a local Supabase stack.
    const local = ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

function initialize(): SupabaseClient | null {
  const config = resolveSupabaseConfig(import.meta.env);
  if (!config) return null;
  const url = new URL(config.url);
  if (import.meta.env.PROD && (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co') || url.port || url.username || url.password)) {
    console.warn('Production Supabase URL must use the hosted HTTPS project domain; continuing in LocalStorage mode.');
    return null;
  }
  try {
    return createClient(config.url, config.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  } catch {
    console.warn('Supabase initialization failed; continuing in LocalStorage mode.');
    return null;
  }
}

export const supabase: SupabaseClient | null = initialize();
export const isSupabaseConfigured = supabase !== null;
