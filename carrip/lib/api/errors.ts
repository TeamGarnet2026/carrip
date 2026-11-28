import { FREE_PLAN_ENDED_MESSAGE, PlacesQuotaExceededError } from '@/lib/google/quota'

/**
 * 利用者にそのまま見せてよいエラー。
 * これ以外の Error（DB・外部 API・内部処理の失敗）は、内部情報が漏れないよう
 * 決まった文言に置き換えてレスポンスを返す。
 */
export class PublicError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PublicError'
  }
}

export function publicErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof PublicError) return error.message
  if (error instanceof PlacesQuotaExceededError) return FREE_PLAN_ENDED_MESSAGE
  return fallback
}
