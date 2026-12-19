/**
 * ブラウザ上の Google マップ表示用 API キー。
 * サーバー用の GOOGLE_CLOUD_API_KEY は流用しない（バンドルに埋め込まれて漏れるため）。
 * 未設定なら空文字を返し、地図は OpenStreetMap にフォールバックする。
 */
export function getGoogleMapsApiKey(): string {
  return process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ''
}
