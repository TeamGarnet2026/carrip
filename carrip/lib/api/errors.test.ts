import { describe, expect, it } from 'vitest'
import { PublicError, publicErrorMessage } from '@/lib/api/errors'
import { FREE_PLAN_ENDED_MESSAGE, PlacesQuotaExceededError } from '@/lib/google/quota'

describe('publicErrorMessage', () => {
  it('returns the message of PublicError', () => {
    expect(publicErrorMessage(new PublicError('出発地が見つかりません'), 'x')).toBe(
      '出発地が見つかりません'
    )
  })

  it('hides internal error details', () => {
    expect(
      publicErrorMessage(new Error('relation "trips" does not exist'), '保存に失敗しました')
    ).toBe('保存に失敗しました')
    expect(publicErrorMessage('boom', '失敗しました')).toBe('失敗しました')
  })

  it('maps quota errors to the free plan message', () => {
    expect(publicErrorMessage(new PlacesQuotaExceededError('429'), 'x')).toBe(
      FREE_PLAN_ENDED_MESSAGE
    )
  })
})
