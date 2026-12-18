import { NextResponse } from 'next/server'
import { getRedis, isRedisConfigured } from '@/lib/redis/client'

const memoryCounters = new Map<string, { count: number; resetAt: number }>()

export type RateLimitOptions = {
  /** 用途ごとの名前（キーの区別に使う） */
  name: string
  limit: number
  windowSeconds: number
}

/** メモリのカウンターがこの件数を超えたら、期限切れの分を捨てる */
const MEMORY_COUNTER_PRUNE_THRESHOLD = 10_000

/**
 * 回数制限に使う利用者の IP。
 * x-forwarded-for の先頭は利用者が自由に書けるため、偽装できない値を優先する。
 */
export function clientIdentifier(request: Request): string {
  // Vercel が付ける値。利用者が送った同名ヘッダーは Vercel が上書きする
  const vercel = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim()
  if (vercel) return vercel

  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp

  // 直前のプロキシが付けた末尾の値を使う
  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (forwarded?.length) return forwarded[forwarded.length - 1]

  return 'unknown'
}

function pruneMemoryCounters(now: number) {
  if (memoryCounters.size <= MEMORY_COUNTER_PRUNE_THRESHOLD) return
  for (const [key, entry] of memoryCounters) {
    if (now > entry.resetAt) memoryCounters.delete(key)
  }
}

async function incrementCounter(
  key: string,
  windowSeconds: number
): Promise<number> {
  if (isRedisConfigured()) {
    const redis = getRedis()
    const count = await redis.incr(key)
    if (count === 1) {
      await redis.expire(key, windowSeconds)
    }
    return count
  }

  const now = Date.now()
  pruneMemoryCounters(now)
  const entry = memoryCounters.get(key)
  if (!entry || now > entry.resetAt) {
    memoryCounters.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
    return 1
  }
  entry.count += 1
  return entry.count
}

/**
 * 上限を超えたら 429 レスポンスを返す。超えていなければ null。
 * Redis 障害時は利用者を止めないよう制限せずに通す。
 */
export async function enforceRateLimit(
  request: Request,
  options: RateLimitOptions
): Promise<NextResponse | null> {
  const window = Math.floor(Date.now() / 1000 / options.windowSeconds)
  const key = `ratelimit:${options.name}:${clientIdentifier(request)}:${window}`

  try {
    const count = await incrementCounter(key, options.windowSeconds)
    if (count <= options.limit) return null
  } catch (error) {
    console.warn('Rate limit check failed, allowing request:', error)
    return null
  }

  return NextResponse.json(
    {
      error:
        '短時間にリクエストが集中したため、一時的に制限しています。少し待ってからお試しください',
    },
    {
      status: 429,
      headers: { 'Retry-After': String(options.windowSeconds) },
    }
  )
}

/** 複数の時間枠（分・時など）の制限を順に確認し、最初に超えたものの 429 を返す */
export async function enforceRateLimits(
  request: Request,
  optionsList: RateLimitOptions[]
): Promise<NextResponse | null> {
  for (const options of optionsList) {
    const limited = await enforceRateLimit(request, options)
    if (limited) return limited
  }
  return null
}

/** ルート生成（NAVITIME・Google を複数回呼ぶため課金が大きい） */
export const ROUTE_BUILD_RATE_LIMITS: RateLimitOptions[] = [
  { name: 'routes-build-minute', limit: 5, windowSeconds: 60 },
  { name: 'routes-build-hour', limit: 30, windowSeconds: 60 * 60 },
]

/** ルート再計算（POI 編集のたびに呼ばれるため build より緩める） */
export const ROUTE_RECALCULATE_RATE_LIMITS: RateLimitOptions[] = [
  { name: 'routes-recalculate-minute', limit: 20, windowSeconds: 60 },
  { name: 'routes-recalculate-hour', limit: 200, windowSeconds: 60 * 60 },
]
