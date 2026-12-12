/**
 * 実効燃費の計算（仕様書 4-5「車種プリセット定義」/ FR-02 燃料費）。
 * 実効燃費 = カタログ燃費 × 車種係数 × 道路係数 × 季節係数
 * EV は燃費の代わりに電費（km/kWh）を同じ式で補正する。
 */

/** fuel_km_l が送られてこなかったときのカタログ燃費（km/L、EV は km/kWh） */
export const DEFAULT_CATALOG_FUEL_KM_L: Record<string, number> = {
  kei: 23,
  compact: 18,
  sedan: 15,
  minivan: 11,
  suv: 12,
  large: 11,
  ev: 7,
  custom: 15,
}

const FALLBACK_CATALOG_FUEL_KM_L = 15

/** 車種ごとの実効補正係数（仕様書の表どおり） */
export const VEHICLE_EFFICIENCY_FACTOR: Record<string, number> = {
  kei: 0.8,
  compact: 0.82,
  sedan: 0.82,
  minivan: 0.8,
  suv: 0.79,
  large: 0.78,
  ev: 0.85,
  custom: 0.82,
}

/** 表にない車種はカスタム入力と同じ係数を使う */
const DEFAULT_VEHICLE_EFFICIENCY_FACTOR = 0.82

/** 道路係数。仕様に値が未定義のため当面 1.0（補正なし） */
export const ROAD_EFFICIENCY_FACTOR = 1.0

/** 季節係数。仕様に値が未定義のため当面 1.0（補正なし） */
export const SEASON_EFFICIENCY_FACTOR = 1.0

export type VehicleEfficiencyInput = {
  type: string
  fuel_km_l?: number | null
}

export function getCatalogFuelEfficiency(vehicle: VehicleEfficiencyInput): number {
  if (vehicle.fuel_km_l) return vehicle.fuel_km_l
  return DEFAULT_CATALOG_FUEL_KM_L[vehicle.type] ?? FALLBACK_CATALOG_FUEL_KM_L
}

export function getVehicleEfficiencyFactor(vehicleType: string): number {
  return VEHICLE_EFFICIENCY_FACTOR[vehicleType] ?? DEFAULT_VEHICLE_EFFICIENCY_FACTOR
}

/** 燃料費の計算に使う実効燃費（km/L、EV は km/kWh） */
export function getEffectiveFuelEfficiency(vehicle: VehicleEfficiencyInput): number {
  return (
    getCatalogFuelEfficiency(vehicle) *
    getVehicleEfficiencyFactor(vehicle.type) *
    ROAD_EFFICIENCY_FACTOR *
    SEASON_EFFICIENCY_FACTOR
  )
}
