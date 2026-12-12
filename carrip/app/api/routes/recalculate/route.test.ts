import { beforeEach, describe, expect, it, vi } from 'vitest'

const recalculateRoute = vi.fn()

vi.mock('@/lib/redis/client', () => ({
  isRedisConfigured: () => false,
  getRedis: () => {
    throw new Error('not used')
  },
}))
vi.mock('@/lib/routes/schema', () => ({
  routeRecalculateSchema: { parse: (value: unknown) => value },
}))
vi.mock('@/lib/routes/build', () => ({
  isRouteGenerationConfigured: () => true,
}))
vi.mock('@/lib/routes/recalculate', () => ({
  recalculateRoute: (...args: unknown[]) => recalculateRoute(...args),
  recalculateRouteStub: async () => ({}),
}))

const { POST } = await import('@/app/api/routes/recalculate/route')

function post(ip: string, query = '') {
  return POST(
    new Request(`http://localhost/api/routes/recalculate${query}`, {
      method: 'POST',
      headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
  )
}

beforeEach(() => {
  recalculateRoute.mockReset()
  recalculateRoute.mockResolvedValue({})
})

describe('POST /api/routes/recalculate rate limit', () => {
  it('returns 429 after 20 live recalculations per minute', async () => {
    const ip = '10.2.0.1'
    for (let i = 0; i < 20; i += 1) {
      expect((await post(ip)).status).toBe(200)
    }

    expect((await post(ip)).status).toBe(429)
    expect(recalculateRoute).toHaveBeenCalledTimes(20)
  })

  it('does not count stub mode', async () => {
    const ip = '10.2.0.2'
    for (let i = 0; i < 25; i += 1) {
      expect((await post(ip, '?mode=stub')).status).toBe(200)
    }
    expect(recalculateRoute).not.toHaveBeenCalled()
  })
})
