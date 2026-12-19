import {
  getCachedPoiSearch,
  setCachedPoiSearch,
} from '@/lib/cache/poi-cache'
import { getGoogleCloudApiKey } from '@/lib/google/config'
import { placesApiError } from '@/lib/google/quota'
import type { PoiPlace } from '@/lib/google/types'
import { pickOpeningHours } from '@/lib/poi/opening-hours'

type PlacesSearchResponse = {
  places?: Array<{
    id?: string
    displayName?: { text?: string }
    formattedAddress?: string
    location?: { latitude?: number; longitude?: number }
    rating?: number
    userRatingCount?: number
    priceLevel?: string
    priceRange?: PoiPlace['priceRange']
    regularOpeningHours?: unknown
    businessStatus?: string
  }>
}

function mapPlace(raw: NonNullable<PlacesSearchResponse['places']>[number]): PoiPlace | null {
  if (
    !raw.id ||
    !raw.displayName?.text ||
    raw.location?.latitude == null ||
    raw.location?.longitude == null
  ) {
    return null
  }

  return {
    id: raw.id,
    name: raw.displayName.text,
    address: raw.formattedAddress ?? raw.displayName.text,
    lat: raw.location.latitude,
    lng: raw.location.longitude,
    rating: raw.rating,
    userRatingCount: raw.userRatingCount,
    priceRange: raw.priceRange,
    priceLevel: raw.priceLevel,
    openingHours: pickOpeningHours(raw.regularOpeningHours),
    businessStatus: raw.businessStatus,
  }
}

function filterQualityPlaces(places: PoiPlace[]): PoiPlace[] {
  return places
    .filter((place) => {
      if (place.rating != null && place.rating < 3.8) return false
      if (place.userRatingCount != null && place.userRatingCount < 20) return false
      return true
    })
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
}

export type PoiSearchOptions = {
  maxResultCount?: number
  skipQualityFilter?: boolean
  locationBias?: { lat: number; lng: number; radiusMeters?: number }
  /** 例: JP。指定すると、その国の結果を優先する */
  regionCode?: string
}

export async function searchPlacesByText(
  textQuery: string,
  options: PoiSearchOptions = {}
): Promise<PoiPlace[]> {
  // 呼び出し側でキャッシュしていない経路でも API 消費が繰り返されないよう、
  // 検索条件単位でキャッシュする（locationBias は約100m単位に丸めて共有する）
  const bias = options.locationBias
  const cacheKey = [
    'poi:text-search:v1',
    textQuery,
    options.maxResultCount ?? 10,
    options.regionCode ?? '',
    bias
      ? `${bias.lat.toFixed(3)},${bias.lng.toFixed(3)},${bias.radiusMeters ?? 50000}`
      : '',
    options.skipQualityFilter ? 'raw' : 'filtered',
  ].join('|')

  const cached = await getCachedPoiSearch(cacheKey)
  if (cached) return cached

  const apiKey = getGoogleCloudApiKey()
  const body: Record<string, unknown> = {
    textQuery,
    languageCode: 'ja',
    maxResultCount: options.maxResultCount ?? 10,
  }
  if (options.regionCode) body.regionCode = options.regionCode

  if (options.locationBias) {
    body.locationBias = {
      circle: {
        center: {
          latitude: options.locationBias.lat,
          longitude: options.locationBias.lng,
        },
        radius: options.locationBias.radiusMeters ?? 50000,
      },
    }
  }

  const response = await fetch(
    'https://places.googleapis.com/v1/places:searchText',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.priceRange,places.priceLevel,places.regularOpeningHours,places.businessStatus',
      },
      body: JSON.stringify(body),
    }
  )

  if (!response.ok) {
    const detail = await response.text()
    throw placesApiError(response.status, detail)
  }

  const data = (await response.json()) as PlacesSearchResponse
  const places = (data.places ?? [])
    .map(mapPlace)
    .filter((place): place is PoiPlace => place !== null)

  const result = options.skipQualityFilter
    ? places
    : filterQualityPlaces(places)

  // 空結果は一時的な検索失敗の可能性があるためキャッシュしない
  if (result.length > 0) {
    await setCachedPoiSearch(cacheKey, result)
  }
  return result
}

export async function searchRestAreas(
  query: string,
  category: 'rest_area' | 'service_area' | 'all' = 'all'
): Promise<PoiPlace[]> {
  // キーワードごとに複数回検索せず、1回の検索でまとめて Places API の消費を抑える
  const textQuery =
    category === 'service_area'
      ? `${query} サービスエリア SA`.trim()
      : category === 'rest_area'
        ? `${query} 道の駅`.trim()
        : `${query} 道の駅 サービスエリア`.trim()

  const places = await searchPlacesByText(textQuery, {
    maxResultCount: 20,
    skipQualityFilter: true,
  })

  const seen = new Set<string>()
  const merged: PoiPlace[] = []

  for (const place of places) {
    if (seen.has(place.id)) continue
    seen.add(place.id)
    const inferredCategory =
      place.name.includes('サービスエリア') || place.name.includes('SA')
        ? 'service_area'
        : place.name.includes('道の駅')
          ? 'rest_area'
          : 'tourist'
    merged.push({
      ...place,
      category: category === 'all' ? inferredCategory : category,
    })
  }

  return merged.slice(0, 20)
}

export async function searchTouristPois(
  query: string,
  prefecture?: string
): Promise<PoiPlace[]> {
  const textQuery = prefecture
    ? `${prefecture} ${query} 観光`
    : `${query} 観光`
  return searchPlacesByText(textQuery, { maxResultCount: 20 })
}
