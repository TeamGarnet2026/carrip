import { VEHICLE_PRESETS } from '@/lib/plan/constants'
import type { FuelType } from '@/lib/routes/fuel'

export type VehicleSpec = {
  type: string
  fuel_km_l?: number
  fuel_type?: FuelType
}

const DEFAULT_VEHICLE_CAPACITY = 5

/** 車種ごとの乗車定員を返す */
export function getVehicleCapacity(type: string): number {
  const preset = VEHICLE_PRESETS.find((item) => item.id === type)
  return preset?.capacity ?? DEFAULT_VEHICLE_CAPACITY
}

/** 複数台の合計乗車定員を返す */
export function getTotalVehicleCapacity(vehicles: VehicleSpec[]): number {
  return vehicles.reduce((sum, vehicle) => sum + getVehicleCapacity(vehicle.type), 0)
}

/**
 * 人数が乗車定員を超える場合は車を追加し、余分な車がある場合は必要最小台数に調整する。
 */
export function syncVehiclesForPeople(
  vehicles: VehicleSpec[],
  people: number
): VehicleSpec[] {
  const base: VehicleSpec = vehicles[0] ?? { type: 'compact' }
  const next: VehicleSpec[] = []
  let capacity = 0

  for (const vehicle of vehicles) {
    next.push(vehicle)
    capacity += getVehicleCapacity(vehicle.type)
    if (capacity >= people) return next
  }

  while (capacity < people && next.length < 15) {
    const added: VehicleSpec = { ...base }
    next.push(added)
    capacity += getVehicleCapacity(added.type)
  }

  return next
}

/** リクエストから車両一覧を取り出す（vehicles 未指定なら従来の vehicle 1台） */
export function resolveRequestVehicles(request: {
  vehicle: VehicleSpec
  vehicles?: VehicleSpec[]
}): VehicleSpec[] {
  if (request.vehicles && request.vehicles.length > 0) {
    return request.vehicles
  }
  return [request.vehicle]
}
