import { describe, expect, it } from 'vitest'
import { SHARE_EXPIRY_DAYS, shareExpiresAt } from '@/lib/share/expiry'

describe('shareExpiresAt', () => {
  it('expires 30 days after creation', () => {
    expect(SHARE_EXPIRY_DAYS).toBe(30)
    const created = new Date('2026-12-05T10:00:00+09:00')
    expect(shareExpiresAt(created).getTime() - created.getTime()).toBe(30 * 24 * 60 * 60 * 1000)
  })

  it('does not mutate the given date', () => {
    const created = new Date('2026-12-05T10:00:00+09:00')
    shareExpiresAt(created)
    expect(created.toISOString()).toBe('2026-12-05T01:00:00.000Z')
  })
})
