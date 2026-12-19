import { VEHICLE_PRESETS } from '@/lib/plan/constants'
import type { FuelType } from '@/lib/routes/fuel'

export type VehicleSpec = {
  type: string
  fuel_km_l?: number
  fuel_type?: FuelType
  /** カスタム車種で直接入力する乗車定員（1〜15人） */
  capacity?: number
}

const DEFAULT_VEHICLE_CAPACITY = 5

/** 車種ごとの乗車定員を返す（カスタム車種は入力値を優先） */
export function getVehicleCapacity(
  vehicle: Pick<VehicleSpec, 'type' | 'capacity'> | string
): number {
  if (typeof vehicle !== 'string') {
    if (
      vehicle.type === 'custom' &&
      vehicle.capacity != null &&
      Number.isFinite(vehicle.capacity) &&
      vehicle.capacity >= 1
    ) {
      return Math.min(15, Math.floor(vehicle.capacity))
    }
    const preset = VEHICLE_PRESETS.find((item) => item.id === vehicle.type)
    return preset?.capacity ?? DEFAULT_VEHICLE_CAPACITY
  }
  const preset = VEHICLE_PRESETS.find((item) => item.id === vehicle)
  return preset?.capacity ?? DEFAULT_VEHICLE_CAPACITY
}

/** 複数台の合計乗車定員を返す */
export function getTotalVehicleCapacity(vehicles: VehicleSpec[]): number {
  return vehicles.reduce((sum, vehicle) => sum + getVehicleCapacity(vehicle), 0)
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
    capacity += getVehicleCapacity(vehicle)
    if (capacity >= people) return next
  }

  while (capacity < people && next.length < 15) {
    const added: VehicleSpec = { ...base }
    next.push(added)
    capacity += getVehicleCapacity(added)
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
