import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const tableMock = {
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  upsert: vi.fn(),
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => tableMock,
  }),
}))

const { getPersistentCache, setPersistentCache } =
  await import('@/lib/cache/persistent-cache')

const ENV_KEYS = [
  'SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const
const originalEnv = new Map<string, string | undefined>()

beforeEach(() => {
  for (const key of ENV_KEYS) {
    if (!originalEnv.has(key)) originalEnv.set(key, process.env[key])
  }
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key'
  delete process.env.NEXT_PUBLIC_SUPABASE_URL

  tableMock.select.mockReset().mockReturnValue(tableMock)
  tableMock.eq.mockReset().mockReturnValue(tableMock)
  tableMock.maybeSingle.mockReset()
  tableMock.upsert.mockReset().mockResolvedValue({ error: null })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  for (const [key, value] of originalEnv) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
  vi.restoreAllMocks()
})

describe('persistent cache', () => {
  it('returns the cached value before expiry', async () => {
    tableMock.maybeSingle.mockResolvedValue({
      data: {
        value: [{ id: 'a' }],
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      },
      error: null,
    })

    await expect(getPersistentCache('k')).resolves.toEqual([{ id: 'a' }])
    expect(tableMock.select).toHaveBeenCalledWith('value, expires_at')
    expect(tableMock.eq).toHaveBeenCalledWith('cache_key', 'k')
  })

  it('returns null after expiry', async () => {
    tableMock.maybeSingle.mockResolvedValue({
      data: {
        value: [{ id: 'a' }],
        expires_at: new Date(Date.now() - 1000).toISOString(),
      },
      error: null,
    })

    await expect(getPersistentCache('k')).resolves.toBeNull()
  })

  it('returns null when the row is missing or the query fails', async () => {
    tableMock.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    await expect(getPersistentCache('missing')).resolves.toBeNull()

    tableMock.maybeSingle.mockResolvedValueOnce({
      data: null,
      error: new Error('relation "places_cache" does not exist'),
    })
    await expect(getPersistentCache('broken')).resolves.toBeNull()
  })

  it('upserts with an expiry derived from the TTL', async () => {
    await setPersistentCache('k', [{ id: 'a' }], 3600)

    expect(tableMock.upsert).toHaveBeenCalledTimes(1)
    const [row, options] = tableMock.upsert.mock.calls[0] as [
      { cache_key: string; value: unknown; expires_at: string },
      { onConflict: string },
    ]
    expect(row.cache_key).toBe('k')
    expect(row.value).toEqual([{ id: 'a' }])
    expect(options).toEqual({ onConflict: 'cache_key' })
    const ttlMs = Date.parse(row.expires_at) - Date.now()
    expect(ttlMs).toBeGreaterThan(3600_000 - 5000)
    expect(ttlMs).toBeLessThanOrEqual(3600_000)
  })

  it('does not throw when the write fails', async () => {
    tableMock.upsert.mockRejectedValueOnce(new Error('down'))
    await expect(setPersistentCache('k', [], 60)).resolves.toBeUndefined()
  })

  it('is disabled without the service role key', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY

    await expect(getPersistentCache('k')).resolves.toBeNull()
    await expect(setPersistentCache('k', [], 60)).resolves.toBeUndefined()
    expect(tableMock.maybeSingle).not.toHaveBeenCalled()
    expect(tableMock.upsert).not.toHaveBeenCalled()
  })
})
