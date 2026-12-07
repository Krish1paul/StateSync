import type { PersistedWorkspaceState } from '@/types/state'

/**
 * Produces canonical JSON with recursively sorted object keys so identical
 * operational states always yield the exact same serialized string.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`
  }

  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  const entries = keys
    .filter((k) => record[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalizeJson(record[k])}`)

  return `{${entries.join(',')}}`
}

function fallbackDeterministicHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length
  let h2 = 0x41c6ce57 ^ input.length
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const combined =
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  return `fnv_${combined}`
}

/**
 * Generates a deterministic SHA-256 hex digest of a persisted operational state.
 * Falls back cleanly if Web Crypto SubtleCrypto is unavailable (e.g., plain HTTP LAN).
 */
export async function computeStateHash(
  state: PersistedWorkspaceState,
): Promise<string> {
  const canonical = canonicalizeJson(state)

  try {
    if (
      typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof TextEncoder !== 'undefined'
    ) {
      const encoded = new TextEncoder().encode(canonical)
      const digest = await crypto.subtle.digest('SHA-256', encoded)
      const bytes = Array.from(new Uint8Array(digest))
      return `sha256_${bytes.map((b) => b.toString(16).padStart(2, '0')).join('')}`
    }
  } catch {
    // Fall back to deterministic non-crypto hash
  }

  return fallbackDeterministicHash(canonical)
}
