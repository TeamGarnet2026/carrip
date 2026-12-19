import { ROUTE_CACHE_TTL_SECONDS } from '@/lib/cache/constants'
import {
  getPersistentCache,
  setPersistentCache,
} from '@/lib/cache/persistent-cache'
import { getGoogleCloudApiKey } from '@/lib/google/config'
import {
  needsAdmissionDetailsFetch,
  parseAdmissionFeeFromPlace,
} from '@/lib/google/admission-fee'
import { lookupLocalGeocode } from '@/lib/google/geocode-fallback'
import { placesApiError } from '@/lib/google/quota'
import type { PoiPlace } from '@/lib/google/types'
import { pickOpeningHours } from '@/lib/poi/opening-hours'

const PREFERENCE_KEYWORDS: Record<string, string> = {
  scenic: '景観 自然',
  onsen: '温泉',
  gourmet: 'グルメ 名物',
  hidden: '穴場',
  view: '絶景 展望',
  experience: '体験',
}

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

export async function searchTouristSpots(
  prefecture: string,
  preferences: string[] = []
): Promise<PoiPlace[]> {
  const apiKey = getGoogleCloudApiKey()
  const prefKeywords = preferences
    .map((p) => PREFERENCE_KEYWORDS[p])
    .filter(Boolean)
    .join(' ')
  const textQuery = `${prefecture} 観光スポット ${prefKeywords}`.trim()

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
      body: JSON.stringify({
        textQuery,
        languageCode: 'ja',
        maxResultCount: 20,
      }),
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

  return filterQualityPlaces(places)
}

export async function geocodeAddress(
  address: string
): Promise<{ lat: number; lng: number } | null> {
  // Places 枠を節約するため、既知の地名は API を叩かない
  const local = lookupLocalGeocode(address)
  if (local) return local

  // 同じ住所のジオコーディングは Supabase キャッシュから再利用する
  const cacheKey = `places:geocode:v1:${address}`
  const cached = await getPersistentCache<{ lat: number; lng: number }>(cacheKey)
  if (
    cached &&
    Number.isFinite(cached.lat) &&
    Number.isFinite(cached.lng)
  ) {
    return cached
  }

  const apiKey = getGoogleCloudApiKey()

  const response = await fetch(
    'https://places.googleapis.com/v1/places:searchText',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'places.location',
      },
      body: JSON.stringify({
        textQuery: address,
        languageCode: 'ja',
        maxResultCount: 1,
      }),
    }
  )

  if (!response.ok) {
    console.warn(
      `geocodeAddress Places API failed (${response.status}), no local fallback for:`,
      address
    )
    return null
  }

  const data = (await response.json()) as PlacesSearchResponse
  const location = data.places?.[0]?.location
  if (location?.latitude == null || location?.longitude == null) return null

  const result = { lat: location.latitude, lng: location.longitude }
  await setPersistentCache(cacheKey, result, ROUTE_CACHE_TTL_SECONDS)
  return result
}

function normalizePlaceResourceName(placeId: string): string {
  return placeId.startsWith('places/') ? placeId : `places/${placeId}`
}

const admissionFeeInFlight = new Map<string, Promise<number>>()

async function fetchPlaceAdmissionFeeUncached(
  placeId: string
): Promise<number> {
  const apiKey = getGoogleCloudApiKey()
  const resourceName = normalizePlaceResourceName(placeId)

  const response = await fetch(
    `https://places.googleapis.com/v1/${resourceName}`,
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'priceRange,priceLevel',
      },
      next: { revalidate: 0 },
    }
  )

  if (!response.ok) return 0

  const data = (await response.json()) as {
    priceRange?: PoiPlace['priceRange']
    priceLevel?: string
  }

  const fee = parseAdmissionFeeFromPlace({
    priceRange: data.priceRange,
    priceLevel: data.priceLevel,
  })
  await setPersistentCache(
    `places:admission-fee:v1:${placeId}`,
    fee,
    ROUTE_CACHE_TTL_SECONDS
  )
  return fee
}

export async function fetchPlaceAdmissionFee(placeId: string): Promise<number> {
  // OSM 由来の地点には Google の place_id が無いため GetPlace を叩かない
  if (placeId.startsWith('osm:')) return 0

  const cacheKey = `places:admission-fee:v1:${placeId}`
  const cached = await getPersistentCache<number>(cacheKey)
  if (typeof cached === 'number') return cached

  // 同じ地点への同時取得（複数ルート候補の並列計算など）を1回にまとめる
  const inFlight = admissionFeeInFlight.get(placeId)
  if (inFlight) return inFlight

  const request = fetchPlaceAdmissionFeeUncached(placeId).finally(() => {
    admissionFeeInFlight.delete(placeId)
  })
  admissionFeeInFlight.set(placeId, request)
  return request
}

export async function resolveAdmissionFeesForStops(
  stops: PoiPlace[]
): Promise<number[]> {
  return Promise.all(
    stops.map(async (stop) => {
      if (!needsAdmissionDetailsFetch(stop)) {
        return parseAdmissionFeeFromPlace(stop)
      }

      return fetchPlaceAdmissionFee(stop.id)
    })
  )
}
