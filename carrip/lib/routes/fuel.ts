export const FUEL_TYPES = ['diesel', 'regular', 'premium'] as const

export type FuelType = (typeof FUEL_TYPES)[number]

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  diesel: '軽油',
  regular: 'ガソリン',
  premium: 'ハイオク',
}

export const FUEL_PRICE_YEN: Record<FuelType, number> = {
  diesel: 140,
  regular: 170,
  premium: 190,
}

/**
 * EV の電気代目安単価（円/kWh）。
 * 仕様書に定義がないため、家電公取協の目安単価（2022年改定・税込 31円/kWh）を採用する。
 */
export const EV_ELECTRICITY_YEN_PER_KWH = 31

export const EV_VEHICLE_TYPE = 'ev'

/** EV は fuel_km_l に電費（km/kWh）を持ち、ガソリン単価ではなく電気代単価で計算する */
export function isEvVehicle(vehicle: { type: string }): boolean {
  return vehicle.type === EV_VEHICLE_TYPE
}

export const VEHICLE_PRESET_TYPES = [
  'compact',
  'kei',
  'sedan',
  'suv',
  'minivan',
] as const

export type VehiclePresetType = (typeof VEHICLE_PRESET_TYPES)[number]

/** 車種プリセットごとのデフォルト燃料（カスタム以外はアプリ側で決定） */
export const DEFAULT_FUEL_TYPE_BY_VEHICLE: Record<VehiclePresetType, FuelType> = {
  kei: 'regular',
  compact: 'regular',
  sedan: 'regular',
  suv: 'regular',
  minivan: 'regular',
}

export type VehicleFuelInput = {
  type: string
  fuel_type?: FuelType | null
}

export function resolveFuelType(vehicle: VehicleFuelInput): FuelType {
  if (vehicle.fuel_type) {
    return vehicle.fuel_type
  }

  if (vehicle.type in DEFAULT_FUEL_TYPE_BY_VEHICLE) {
    return DEFAULT_FUEL_TYPE_BY_VEHICLE[
      vehicle.type as VehiclePresetType
    ]
  }

  return 'regular'
}

export function getFuelPriceYen(vehicle: VehicleFuelInput): number {
  if (isEvVehicle(vehicle)) return EV_ELECTRICITY_YEN_PER_KWH
  return FUEL_PRICE_YEN[resolveFuelType(vehicle)]
}
