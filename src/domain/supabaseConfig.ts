/**
 * Pure validation of the public Supabase browser configuration.
 *
 * Only a project URL and a publishable/anon key are accepted. Secret keys
 * (`sb_secret_…`) and JWTs with a `service_role` claim are rejected before the
 * Supabase client is created.
 */

export interface SupabasePublicConfig {
  readonly url: string
  readonly publishableKey: string
}

function readValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null
}

export function isSecretSupabaseKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) {
    return true
  }

  const parts = key.split('.')

  if (parts.length !== 3) {
    return false
  }

  try {
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')),
    ) as { role?: unknown }

    return payload.role === 'service_role'
  } catch {
    return false
  }
}

export function resolveSupabaseConfig(
  env: Record<string, unknown> | null | undefined,
): SupabasePublicConfig | null {
  if (!env) {
    return null
  }

  const url = readValue(env.VITE_SUPABASE_URL)
  const publishableKey = readValue(env.VITE_SUPABASE_PUBLISHABLE_KEY)

  if (!url || !publishableKey || isSecretSupabaseKey(publishableKey)) {
    return null
  }

  try {
    const parsed = new URL(url)

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null
    }
  } catch {
    return null
  }

  return { url, publishableKey }
}
