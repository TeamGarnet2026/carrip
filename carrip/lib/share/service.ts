import type { SupabaseClient } from '@supabase/supabase-js'
import { shareExpiresAt } from '@/lib/share/expiry'
import type { Database } from '@/types/supabase'

type DbClient = SupabaseClient<Database>

const SHORT_CODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'
// DB の short_code 列の長さ制約が不明なため既存と同じ 8 文字に揃える
const SHORT_CODE_LENGTH = 8

/** 推測されにくいよう暗号論的乱数で生成する（252 = 36 * 7 で偏りを除く） */
function generateShortCode(): string {
  let code = ''
  while (code.length < SHORT_CODE_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(SHORT_CODE_LENGTH * 2))
    for (const byte of bytes) {
      if (byte >= 252) continue
      code += SHORT_CODE_CHARS[byte % SHORT_CODE_CHARS.length]
      if (code.length === SHORT_CODE_LENGTH) break
    }
  }
  return code
}

export async function createShareForRoute(
  supabase: DbClient,
  routeId: string,
  userId: string,
  baseUrl: string
) {
  const { data: route, error: routeError } = await supabase
    .from('routes')
    .select('id, trip_id')
    .eq('id', routeId)
    .maybeSingle()

  if (routeError) {
    throw new Error(routeError.message)
  }

  if (!route?.trip_id) {
    return null
  }

  const { data: trip, error: tripError } = await supabase
    .from('trips')
    .select('owner_id')
    .eq('id', route.trip_id)
    .maybeSingle()

  if (tripError) {
    throw new Error(tripError.message)
  }

  if (!trip || trip.owner_id !== userId) {
    return null
  }

  const expiresAt = shareExpiresAt()

  const { data: existing } = await supabase
    .from('shares')
    .select('*')
    .eq('route_id', routeId)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (existing) {
    return {
      short_code: existing.short_code,
      share_url: `${baseUrl}/share/${existing.short_code}`,
      expires_at: existing.expires_at,
    }
  }

  let shortCode = generateShortCode()
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data, error } = await supabase
      .from('shares')
      .insert({
        route_id: routeId,
        short_code: shortCode,
        expires_at: expiresAt.toISOString(),
        created_by: userId,
      })
      .select('*')
      .single()

    if (!error && data) {
      return {
        short_code: data.short_code,
        share_url: `${baseUrl}/share/${data.short_code}`,
        expires_at: data.expires_at,
      }
    }

    shortCode = generateShortCode()
  }

  throw new Error('共有URLの生成に失敗しました')
}

export type SharedTripResult =
  | { status: 'not_found' }
  | { status: 'expired' }
  | {
      status: 'ok'
      share: { expires_at: string }
      route: Record<string, unknown> | null
      trip: Record<string, unknown> | null
      stops: Array<Record<string, unknown>>
    }

/**
 * 共有リンクの内容を取得する。
 * テーブルは anon に公開せず、short_code を知っている場合だけ
 * SECURITY DEFINER の RPC が表示に必要なカラムを返す。
 */
export async function getShareByShortCode(
  supabase: DbClient,
  shortCode: string
): Promise<SharedTripResult> {
  if (!/^[a-z0-9]{8,32}$/.test(shortCode)) {
    return { status: 'not_found' }
  }

  const { data, error } = await supabase.rpc('get_shared_trip', {
    p_short_code: shortCode,
  })

  if (error) {
    throw new Error(error.message)
  }

  const result = data as SharedTripResult | null
  if (!result || typeof result !== 'object' || !('status' in result)) {
    return { status: 'not_found' }
  }
  return result
}
