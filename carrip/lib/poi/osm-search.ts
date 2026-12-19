import type { PoiPlace } from '@/lib/google/types'
import type { LatLng } from '@/lib/maps/route-corridor'

/**
 * OpenStreetMap（Overpass API）による周辺施設検索。
 *
 * 運転交代地点（SA/PA・コンビニ）は Places API の無料枠を多く消費するため、
 * まずは無料の Overpass API で探し、見つからない場合にだけ Places へフォールバックする。
 * 返却する地点の id は `osm:<type>:<id>` 形式で、Google の place_id と区別できる。
 */

export type OsmNearbyKind = 'highway_rest' | 'convenience'

const OVERPASS_ENDPOINT = 'https://overpass-api.de/api/interpreter'
const OVERPASS_TIMEOUT_MS = 15000

export type OsmElement = {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
  tags?: Record<string, string>
}

export function buildOverpassQuery(
  kind: OsmNearbyKind,
  point: LatLng,
  radiusMeters: number
): string {
  const around = `${Math.round(radiusMeters)},${point.lat},${point.lng}`
  const selector =
    kind === 'highway_rest'
      ? '["highway"~"^(services|rest_area)$"]'
      : '["shop"="convenience"]'
  const types =
    kind === 'highway_rest' ? ['node', 'way', 'relation'] : ['node', 'way']

  const lines = types.map((type) => `  ${type}${selector}(around:${around});`)
  return `[out:json][timeout:20];\n(\n${lines.join('\n')}\n);\nout center tags 40;`
}

function categoryFor(kind: OsmNearbyKind, tags: Record<string, string>): string {
  if (kind === 'convenience') return 'convenience_store'
  if (tags.highway === 'rest_area') return 'parking_area'
  return 'service_area'
}

export function parseOverpassElements(
  elements: OsmElement[],
  kind: OsmNearbyKind
): PoiPlace[] {
  const places: PoiPlace[] = []
  const seen = new Set<string>()

  for (const element of elements) {
    const tags = element.tags ?? {}
    const name = tags['name:ja']?.trim() || tags.name?.trim()
    if (!name) continue

    const lat = element.lat ?? element.center?.lat
    const lng = element.lon ?? element.center?.lon
    if (lat == null || lng == null) continue

    const id = `osm:${element.type}:${element.id}`
    if (seen.has(id)) continue
    seen.add(id)

    const address =
      tags['addr:full'] ||
      [tags['addr:state'], tags['addr:city'], tags['addr:street']]
        .filter(Boolean)
        .join('') ||
      name

    places.push({
      id,
      name,
      address,
      lat,
      lng,
      category: categoryFor(kind, tags),
    })
  }

  return places
}

export async function searchOsmNearby(
  kind: OsmNearbyKind,
  point: LatLng,
  radiusMeters: number
): Promise<PoiPlace[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS)

  try {
    const response = await fetch(OVERPASS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Carrip/0.1 (server-side POI search)',
      },
      body: new URLSearchParams({
        data: buildOverpassQuery(kind, point, radiusMeters),
      }).toString(),
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`Overpass API error (${response.status})`)
    }

    const data = (await response.json()) as { elements?: OsmElement[] }
    return parseOverpassElements(data.elements ?? [], kind)
  } finally {
    clearTimeout(timer)
  }
}
