const DEFAULT_REDIRECT = '/trips'
const DUMMY_ORIGIN = 'https://carrip.invalid'

/**
 * ログイン後の遷移先として、同じサイト内のパスだけを許可する。
 * `//evil.com` や `/\evil.com`（ブラウザが `//evil.com` と解釈する）、
 * 制御文字を含む値など、外部サイトへ飛ばされうる値は既定のパスに置き換える。
 */
export function safeRedirectPath(
  path: string | null | undefined,
  fallback: string = DEFAULT_REDIRECT
): string {
  if (!path || !path.startsWith('/')) return fallback
  if (path.startsWith('//') || path.includes('\\')) return fallback
  if (/[\u0000-\u001f\u007f]/.test(path)) return fallback

  try {
    const url = new URL(path, DUMMY_ORIGIN)
    if (url.origin !== DUMMY_ORIGIN) return fallback
    return url.pathname + url.search + url.hash
  } catch {
    return fallback
  }
}
