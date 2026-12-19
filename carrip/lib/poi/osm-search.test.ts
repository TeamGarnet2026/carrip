import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildOverpassQuery,
  parseOverpassElements,
  searchOsmNearby,
  type OsmElement,
} from '@/lib/poi/osm-search'

const point = { lat: 35.0, lng: 136.05 }

describe('buildOverpassQuery', () => {
  it('queries highway rest areas around the point', () => {
    const query = buildOverpassQuery('highway_rest', point, 40000)
    expect(query).toContain('["highway"~"^(services|rest_area)$"]')
    expect(query).toContain('(around:40000,35,136.05)')
    expect(query).toContain('out center tags 40;')
  })

  it('queries convenience stores around the point', () => {
    const query = buildOverpassQuery('convenience', point, 5000)
    expect(query).toContain('["shop"="convenience"]')
    expect(query).toContain('(around:5000,35,136.05)')
    expect(query).not.toContain('relation')
  })
})

describe('parseOverpassElements', () => {
  it('maps highway services to service_area with an osm id', () => {
    const elements: OsmElement[] = [
      {
        type: 'node',
        id: 1,
        lat: 35.1,
        lon: 136.2,
        tags: { 'name:ja': 'テストサービスエリア', highway: 'services' },
      },
    ]

    expect(parseOverpassElements(elements, 'highway_rest')).toEqual([
      {
        id: 'osm:node:1',
        name: 'テストサービスエリア',
        address: 'テストサービスエリア',
        lat: 35.1,
        lng: 136.2,
        category: 'service_area',
      },
    ])
  })

  it('maps rest_area to parking_area and uses way centers', () => {
    const elements: OsmElement[] = [
      {
        type: 'way',
        id: 2,
        center: { lat: 35.2, lon: 136.3 },
        tags: { name: 'テストPA', highway: 'rest_area' },
      },
    ]

    const places = parseOverpassElements(elements, 'highway_rest')
    expect(places).toHaveLength(1)
    expect(places[0]).toMatchObject({
      id: 'osm:way:2',
      category: 'parking_area',
      lat: 35.2,
      lng: 136.3,
    })
  })

  it('maps convenience stores and skips unnamed or coord-less elements', () => {
    const elements: OsmElement[] = [
      {
        type: 'node',
        id: 3,
        lat: 35.0,
        lon: 136.0,
        tags: { name: 'セブン-イレブン', shop: 'convenience' },
      },
      { type: 'node', id: 4, lat: 35.0, lon: 136.0, tags: { shop: 'convenience' } },
      { type: 'node', id: 5, tags: { name: '座標なし', shop: 'convenience' } },
      {
        type: 'node',
        id: 3,
        lat: 35.0,
        lon: 136.0,
        tags: { name: '重複', shop: 'convenience' },
      },
    ]

    const places = parseOverpassElements(elements, 'convenience')
    expect(places.map((place) => place.id)).toEqual(['osm:node:3'])
    expect(places[0]?.category).toBe('convenience_store')
  })
})

describe('searchOsmNearby', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('posts the query to Overpass and parses the response', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        elements: [
          {
            type: 'node',
            id: 9,
            lat: 35.3,
            lon: 136.4,
            tags: { name: 'テストSA', highway: 'services' },
          },
        ],
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const places = await searchOsmNearby('highway_rest', point, 40000)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(places).toHaveLength(1)
    expect(places[0]?.id).toBe('osm:node:9')
  })

  it('throws on a non-ok response so callers can fall back', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(searchOsmNearby('convenience', point, 5000)).rejects.toThrow(
      'Overpass API error (429)'
    )
  })
})
