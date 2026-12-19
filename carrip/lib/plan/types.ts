import type {
  RouteGenerateRequest,
  RouteSearchResponse,
  RouteStop,
} from '@/lib/routes/types'

export type StopOrderMode = 'auto' | 'manual'

export type OriginPlace = {
  lat: number
  lng: number
  /** 例: 京都府。現在地など都道府県が分からないときは undefined */
  prefecture?: string
}

export type TripFormValues = {
  origin: string
  /** 出発地を候補から選んだ（または現在地を使った）ときの位置。手入力のままなら undefined */
  originPlace?: OriginPlace
  prefecture: string[]
  departureDate: string
  days: number
  people: number
  vehicle: {
    type: string
    fuel_km_l?: number
    fuel_type?: 'diesel' | 'regular' | 'premium'
    capacity?: number
  }
  /** 人数が1台の定員を超える場合の全車両リスト（1台目は vehicle と同じ） */
  vehicles?: Array<{
    type: string
    fuel_km_l?: number
    fuel_type?: 'diesel' | 'regular' | 'premium'
    capacity?: number
  }>
  budgetPerPerson: number | null
  budgetMode: 'per_person' | 'total'
  preferences: string[]
  options: {
    useHighway: boolean
    departureTime: string
    maxDriveMin: number
    etcCard: boolean
    parkingSize: 'standard' | 'large'
    roundTrip: boolean
  }
}

export type PlanSession = {
  id: string
  form: TripFormValues
  /** 行き先選択画面で選んだ場所（選んだ順） */
  spots?: RouteStop[]
  orderMode?: StopOrderMode
  /** 行き先の選び方（おすすめで自動選択 / 自分で選ぶ） */
  spotSelectMode?: 'auto' | 'manual'
  /** spots がおすすめから自動で選んだまま（編集していない）なら true */
  spotsAutoPicked?: boolean
  routes?: RouteSearchResponse
  selectedRouteId?: string
  savedTripId?: string
  savedRouteId?: string
}

export function defaultTripFormValues(): TripFormValues {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)

  return {
    origin: '',
    prefecture: [],
    departureDate: tomorrow.toISOString().slice(0, 10),
    days: 1,
    people: 2,
    vehicle: { type: 'compact' },
    budgetPerPerson: null,
    budgetMode: 'per_person',
    preferences: [],
    options: {
      useHighway: true,
      departureTime: '08:00',
      maxDriveMin: 120,
      etcCard: true,
      parkingSize: 'standard',
      roundTrip: true,
    },
  }
}

export function toRouteGenerateRequest(
  form: TripFormValues
): RouteGenerateRequest {
  const budgetPerPerson =
    form.budgetPerPerson == null
      ? undefined
      : form.budgetMode === 'per_person'
        ? form.budgetPerPerson
        : Math.ceil(form.budgetPerPerson / form.people)

  return {
    origin: form.origin,
    ...(form.originPlace
      ? { origin_location: { lat: form.originPlace.lat, lng: form.originPlace.lng } }
      : {}),
    prefecture: form.prefecture,
    departure_date: form.departureDate,
    days: form.days,
    people: form.people,
    vehicle: form.vehicle,
    ...(form.vehicles && form.vehicles.length > 0
      ? { vehicles: form.vehicles }
      : {}),
    budget_per_person: budgetPerPerson,
    preferences: form.preferences.length > 0 ? form.preferences : undefined,
    options: {
      use_highway: form.options.useHighway,
      departure_time: form.options.departureTime,
      max_drive_min: form.options.maxDriveMin,
      etc_card: form.options.etcCard,
      round_trip: form.options.roundTrip,
    },
  }
}
