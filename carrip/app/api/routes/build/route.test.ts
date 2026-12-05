import { beforeEach, describe, expect, it, vi } from 'vitest'

const buildRoutes = vi.fn()
let cachedResult: unknown = null

vi.mock('@/lib/redis/client', () => ({
  isRedisConfigured: () => false,
  getRedis: () => {
    throw new Error('not used')
  },
}))
vi.mock('@/lib/routes/schema', () => ({
  routeBuildSchema: { parse: (value: unknown) => value },
}))
vi.mock('@/lib/routes/build', () => ({
  isRouteGenerationConfigured: () => true,
  buildRoutes: (...args: unknown[]) => buildRoutes(...args),
}))
vi.mock('@/lib/routes/build-stub', () => ({
  buildRoutesStub: () => ({ routes: [] }),
}))
vi.mock('@/lib/cache/route-cache', () => ({
  getCacheBackend: () => 'memory',
  buildRouteCacheKey: async () => 'cache-key',
  getRouteCacheTtlSeconds: () => 60,
  getCachedRouteSearch: async () => cachedResult,
  setCachedRouteSearch: async () => {},
}))

const { POST } = await import('@/app/api/routes/build/route')

let ipCounter = 0
function newClient() {
  ipCounter += 1
  return `10.1.0.${ipCounter}`
}

function post(ip: string, query = '') {
  return POST(
    new Request(`http://localhost/api/routes/build${query}`, {
      method: 'POST',
      headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
  )
}

beforeEach(() => {
  cachedResult = null
  buildRoutes.mockReset()
  buildRoutes.mockResolvedValue({ routes: [] })
})

describe('POST /api/routes/build rate limit', () => {
  it('returns 429 after 5 live builds per minute and skips the external call', async () => {
    const ip = newClient()
    for (let i = 0; i < 5; i += 1) {
      expect((await post(ip)).status).toBe(200)
    }

    const blocked = await post(ip)
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('Retry-After')).toBe('60')
    expect(buildRoutes).toHaveBeenCalledTimes(5)
  })

  it('does not count cache hits', async () => {
    const ip = newClient()
    cachedResult = { routes: [] }
    for (let i = 0; i < 10; i += 1) {
      expect((await post(ip)).status).toBe(200)
    }
    expect(buildRoutes).not.toHaveBeenCalled()

    cachedResult = null
    expect((await post(ip)).status).toBe(200)
  })

  it('does not count stub mode', async () => {
    const ip = newClient()
    for (let i = 0; i < 10; i += 1) {
      expect((await post(ip, '?mode=stub')).status).toBe(200)
    }
    expect((await post(ip)).status).toBe(200)
  })
})
