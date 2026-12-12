import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PoiPlace } from '@/lib/google/types'

const searchTouristSpots = vi.fn()

vi.mock('@/lib/google/places', () => ({
  searchTouristSpots: (...args: unknown[]) => searchTouristSpots(...args),
}))
vi.mock('@/lib/cache/poi-cache', () => ({
  getCachedPlacesByPrefecture: async () => null,
  setCachedPlacesByPrefecture: async () => {},
}))

const { suggestTouristSpots, toSpotCandidate } = await import('@/lib/poi/suggest')

function place(id: string, lat: number, extra: Partial<PoiPlace> = {}): PoiPlace {
  return { id, name: id, address: '京都府', lat, lng: 135.7, ...extra }
}

// 2026-12-07 は月曜日
const MONDAY_TRIP = { departureDate: '2026-12-07', days: 1 }
const MONDAY_CLOSED: Partial<PoiPlace> = {
  openingHours: {
    periods: [2, 3, 4, 5, 6, 0].map((day) => ({
      open: { day, hour: 9, minute: 0 },
      close: { day, hour: 17, minute: 0 },
    })),
  },
}

beforeEach(() => {
  searchTouristSpots.mockReset()
})

describe('suggestTouristSpots opening hours filter', () => {
  it('excludes places closed on the trip day and keeps unknown ones', async () => {
    searchTouristSpots.mockResolvedValue([
      place('closed-monday', 35.0, MONDAY_CLOSED),
      place('no-hours', 35.1),
      place('gone', 35.2, { businessStatus: 'CLOSED_PERMANENTLY' }),
    ])

    const result = await suggestTouristSpots(['京都府'], [], MONDAY_TRIP)
    expect(result.places.map((p) => p.id)).toEqual(['no-hours'])
  })

  it('does not filter when trip dates are not given', async () => {
    searchTouristSpots.mockResolvedValue([place('closed-monday', 35.0, MONDAY_CLOSED)])
    const result = await suggestTouristSpots(['京都府'], [])
    expect(result.places).toHaveLength(1)
  })
})

describe('toSpotCandidate', () => {
  it('marks places closed on the trip day for search results', () => {
    expect(
      toSpotCandidate(place('a', 35, MONDAY_CLOSED), 'tourist', MONDAY_TRIP).closed_on_trip
    ).toBe(true)
    expect(toSpotCandidate(place('b', 35), 'tourist', MONDAY_TRIP).closed_on_trip).toBeUndefined()
    expect(toSpotCandidate(place('c', 35, MONDAY_CLOSED)).closed_on_trip).toBeUndefined()
  })
})
