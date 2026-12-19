import { describe, expect, it } from 'vitest'
import { safeRedirectPath } from '@/lib/auth/safe-redirect'

describe('safeRedirectPath', () => {
  it('keeps same-site paths with query and hash', () => {
    expect(safeRedirectPath('/plan/abc/confirmed?x=1#top')).toBe(
      '/plan/abc/confirmed?x=1#top'
    )
  })

  it.each([
    undefined,
    null,
    '',
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    '/\\/evil.com',
    '/\tevil.com',
    '/\n/evil.com',
    'javascript:alert(1)',
  ])('falls back for unsafe value %j', (value) => {
    expect(safeRedirectPath(value)).toBe('/trips')
  })
})
