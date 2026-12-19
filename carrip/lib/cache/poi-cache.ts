import { ROUTE_CACHE_TTL_SECONDS } from '@/lib/cache/constants'
import {
  getPersistentCache,
  setPersistentCache,
} from '@/lib/cache/persistent-cache'
import { getRedis, isRedisConfigured } from '@/lib/redis/client'
import type { PoiPlace } from '@/lib/google/types'

const POI_CACHE_KEY_PREFIX = 'poi:search:'

/** 保存する項目を変えたら上げる（v2: 営業時間・営業状態を追加） */
const POI_CACHE_VERSION = 'v2'

function versionedKey(cacheKey: string): string {
  return `${POI_CACHE_VERSION}:${cacheKey}`
}

const memoryCache = new Map<
  string,
  { value: PoiPlace[]; expiresAt: number }
>()

function buildCacheKey(prefectures: string[], preferences: string[]): string {
  return `${POI_CACHE_KEY_PREFIX}${prefectures.sort().join('|')}::${preferences.sort().join('|')}`
}

export function getPoiCacheKey(
  prefectures: string[],
  preferences: string[] = []
): string {
  return buildCacheKey(prefectures, preferences)
}

export async function getCachedPoiSearch(
  cacheKey: string
): Promise<PoiPlace[] | null> {
  const key = versionedKey(cacheKey)

  if (isRedisConfigured()) {
    try {
      const cached = await getRedis().get<PoiPlace[]>(key)
      if (cached) return cached
    } catch (error) {
      console.warn('POI cache read failed:', error)
    }

    // Redis に無い場合は Supabase の永続キャッシュから復元し、Redis にも書き戻す
    const persistent = await getPersistentCache<PoiPlace[]>(key)
    if (persistent && Array.isArray(persistent)) {
      try {
        await getRedis().set(key, persistent, { ex: ROUTE_CACHE_TTL_SECONDS })
      } catch (error) {
        console.warn('POI cache write failed:', error)
      }
      return persistent
    }
    return null
  }

  const entry = memoryCache.get(key)
  if (entry && Date.now() <= entry.expiresAt) return entry.value
  if (entry) memoryCache.delete(key)

  // メモリに無い場合（コールドスタート直後など）は永続キャッシュから復元する
  const persistent = await getPersistentCache<PoiPlace[]>(key)
  if (persistent && Array.isArray(persistent)) {
    memoryCache.set(key, {
      value: persistent,
      expiresAt: Date.now() + ROUTE_CACHE_TTL_SECONDS * 1000,
    })
    return persistent
  }
  return null
}

export async function setCachedPoiSearch(
  cacheKey: string,
  places: PoiPlace[]
): Promise<void> {
  const key = versionedKey(cacheKey)

  if (isRedisConfigured()) {
    try {
      await getRedis().set(key, places, { ex: ROUTE_CACHE_TTL_SECONDS })
    } catch (error) {
      console.warn('POI cache write failed:', error)
    }
  } else {
    memoryCache.set(key, {
      value: places,
      expiresAt: Date.now() + ROUTE_CACHE_TTL_SECONDS * 1000,
    })
  }

  // インスタンスをまたいで共有するため Supabase にも保存する（未設定時は no-op）
  await setPersistentCache(key, places, ROUTE_CACHE_TTL_SECONDS)
}

export async function getCachedPlacesByPrefecture(
  prefecture: string,
  preferences: string[] = []
): Promise<PoiPlace[] | null> {
  return getCachedPoiSearch(getPoiCacheKey([prefecture], preferences))
}

export async function setCachedPlacesByPrefecture(
  prefecture: string,
  preferences: string[],
  places: PoiPlace[]
): Promise<void> {
  await setCachedPoiSearch(getPoiCacheKey([prefecture], preferences), places)
}
