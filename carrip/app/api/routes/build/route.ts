import { NextResponse } from 'next/server'
import { publicErrorMessage } from '@/lib/api/errors'
import { ZodError } from 'zod'
import { enforceRateLimit } from '@/lib/api/rate-limit'
import {
  buildRouteCacheKey,
  getCacheBackend,
  getCachedRouteSearch,
  getRouteCacheTtlSeconds,
  setCachedRouteSearch,
} from '@/lib/cache/route-cache'
import { buildRoutes, isRouteGenerationConfigured } from '@/lib/routes/build'
import { buildRoutesStub } from '@/lib/routes/build-stub'
import { routeBuildSchema } from '@/lib/routes/schema'

function errorResponse(error: unknown, fallbackMessage: string) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: '入力内容に誤りがあります', details: error.flatten() },
      { status: 400 }
    )
  }

  const message = publicErrorMessage(error, fallbackMessage)
  console.error('POST /api/routes/build failed:', error)
  return NextResponse.json({ error: message }, { status: 500 })
}

export async function POST(request: Request) {
  // ログイン不要で Google Routes / NAVITIME を呼ぶため、回数を制限して利用料を抑える
  const limited = await enforceRateLimit(request, {
    name: 'routes-build',
    limit: 10,
    windowSeconds: 60,
  })
  if (limited) return limited

  const { searchParams } = new URL(request.url)

  if (searchParams.get('mode') === 'stub') {
    try {
      const params = routeBuildSchema.parse(await request.json())
      return NextResponse.json({
        ...buildRoutesStub(params),
        cached: false,
        mode: 'stub',
        cache_key: 'stub',
        cache_ttl_seconds: 0,
      })
    } catch (error) {
      return errorResponse(error, 'スタブ生成に失敗しました')
    }
  }

  if (!isRouteGenerationConfigured()) {
    return NextResponse.json(
      {
        error:
          'GOOGLE_CLOUD_API_KEY と RAPIDAPI_KEY / RAPIDAPI_HOST を .env.local に設定してください。',
      },
      { status: 503 }
    )
  }

  try {
    const params = routeBuildSchema.parse(await request.json())
    const cacheBackend = getCacheBackend()
    const cacheKey = await buildRouteCacheKey({ kind: 'build', ...params })
    const ttlSeconds = getRouteCacheTtlSeconds()

    const cached = cacheBackend ? await getCachedRouteSearch(cacheKey) : null
    if (cached) {
      return NextResponse.json({
        ...cached,
        cached: true,
        cache_backend: cacheBackend ?? undefined,
        cache_key: cacheKey,
        cache_ttl_seconds: ttlSeconds,
      })
    }

    const result = await buildRoutes(params)
    if (cacheBackend) {
      await setCachedRouteSearch(cacheKey, result, ttlSeconds)
    }

    return NextResponse.json({
      ...result,
      cached: false,
      cache_backend: cacheBackend ?? undefined,
      cache_key: cacheKey,
      cache_ttl_seconds: ttlSeconds,
    })
  } catch (error) {
    return errorResponse(error, 'ルートの作成に失敗しました')
  }
}
