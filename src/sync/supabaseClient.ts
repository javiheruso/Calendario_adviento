/**
 * Supabase browser client.
 *
 * Only the public project URL and the publishable (anon) key are read. This
 * module never looks at a service-role or secret key, so a build without the
 * two public variables stays exactly as offline as before: it returns `null`
 * and the family panel reports "not configured".
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { resolveSupabaseConfig } from '../domain/supabaseConfig'

export function createSupabaseBrowserClient(
  env: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): SupabaseClient | null {
  const config = resolveSupabaseConfig(env)

  if (!config) {
    return null
  }

  try {
    return createClient(config.url, config.publishableKey, {
      auth: {
        // Keep the adult session across reloads and refresh it in the background.
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  } catch {
    // Blocked storage or an unusable client must degrade to the local/offline app.
    return null
  }
}
