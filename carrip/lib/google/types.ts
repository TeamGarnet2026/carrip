import type { OpeningHours } from '@/lib/poi/opening-hours'

export type PoiPlace = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  rating?: number
  userRatingCount?: number
  priceRange?: {
    startPrice?: {
      currencyCode?: string
      units?: string
      nanos?: number
    }
    endPrice?: {
      currencyCode?: string
      units?: string
      nanos?: number
    }
  }
  priceLevel?: string
  category?: string
  /** 曜日ごとの営業時間帯（Places API の regularOpeningHours.periods） */
  openingHours?: OpeningHours
  /** OPERATIONAL / CLOSED_TEMPORARILY / CLOSED_PERMANENTLY */
  businessStatus?: string
}

export type RouteMetrics = {
  distanceKm: number
  durationMin: number
}
