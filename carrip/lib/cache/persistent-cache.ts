import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from '@/types/supabase'

/**
 * Supabase（public.places_cache）を後段キャッシュにする永続層。
 *
 * メモリ / Redis キャッシュはサーバーレス環境ではインスタンスごとに別々で、
 * コールドスタートで消えてしまうため、Places API の無料枠をすぐに使い切ってしまう。
 * この層はインスタンスをまたいで検索結果を共有するためのもので、
 * SUPABASE_SERVICE_ROLE_KEY が未設定の環境（ローカル開発・テストなど）では無効化し、
 * 従来どおりメモリ / Redis のみの動作にフォールバックする。
 */

type PlacesCacheClient = SupabaseClient<Database>

let client: PlacesCacheClient | null = null
let readWarned = false
let writeWarned = false

function getSupabaseUrl(): string | undefined {
  return (
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    undefined
  )
}

function getServiceRoleKey(): string | undefined {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined
}

export function isPersistentCacheConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getServiceRoleKey())
}

function getClient(): PlacesCacheClient | null {
  if (!isPersistentCacheConfigured()) return null
  if (!client) {
    client = createClient<Database>(getSupabaseUrl()!, getServiceRoleKey()!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return client
}

function warnReadOnce(error: unknown): void {
  if (readWarned) return
  readWarned = true
  console.warn('Persistent cache read failed (disabled until fixed):', error)
}

function warnWriteOnce(error: unknown): void {
  if (writeWarned) return
  writeWarned = true
  console.warn('Persistent cache write failed (disabled until fixed):', error)
}

/**
 * TTL 内のキャッシュ値を取得する。未設定・期限切れ・取得失敗時は null。
 * マイグレーション未適用でテーブルが無い環境でも例外を投げずに null を返す。
 */
export async function getPersistentCache<T>(cacheKey: string): Promise<T | null> {
  const supabase = getClient()
  if (!supabase) return null

  try {
    const { data, error } = await supabase
      .from('places_cache')
      .select('value, expires_at')
      .eq('cache_key', cacheKey)
      .maybeSingle()

    if (error) {
      warnReadOnce(error)
      return null
    }
    if (!data) return null
    if (Date.parse(data.expires_at) <= Date.now()) return null
    // value が null の行は「キャッシュなし」として扱う（保存側では null を入れない）
    if (data.value == null) return null
    return data.value as T
  } catch (error) {
    warnReadOnce(error)
    return null
  }
}

export async function setPersistentCache<T>(
  cacheKey: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  const supabase = getClient()
  if (!supabase) return

  const now = new Date()
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000)

  try {
    const { error } = await supabase.from('places_cache').upsert(
      {
        cache_key: cacheKey,
        value: value as unknown as Json,
        expires_at: expiresAt.toISOString(),
        updated_at: now.toISOString(),
      },
      { onConflict: 'cache_key' }
    )
    if (error) warnWriteOnce(error)
  } catch (error) {
    warnWriteOnce(error)
  }
}
