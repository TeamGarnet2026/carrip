import type { RouteGenerateRequest } from '@/lib/routes/types'
import { calculateTotalAdmissionCost } from '@/lib/google/admission-fee'
import { resolveRequestVehicles } from '@/lib/plan/vehicle'
import { getFuelPriceYen } from '@/lib/routes/fuel'
import { getEffectiveFuelEfficiency } from '@/lib/routes/fuel-efficiency'

export type CostBreakdown = {
  fuel: number
  toll: number
  parking: number
  admission: number
}

export function buildCostBreakdown(
  request: RouteGenerateRequest,
  distanceKm: number,
  tollYen: number,
  admissionFeesPerPerson: number[] = [],
  parkingYen = 0,
  fuelPriceYen?: number
): CostBreakdown {
  const vehicles = resolveRequestVehicles(request)
  const vehicleCount = vehicles.length
  const primaryFuelType = request.vehicle.type === 'ev' ? 'ev' : (request.vehicle.fuel_type ?? 'regular')

  // 各車両の実効燃費と燃料単価で燃料費を計算して合算する
  const fuel = vehicles.reduce((sum, vehicle) => {
    const fuelKmL = getEffectiveFuelEfficiency(vehicle)
    const vFuelType = vehicle.type === 'ev' ? 'ev' : (vehicle.fuel_type ?? 'regular')
    const unitPrice =
      fuelPriceYen != null && vFuelType === primaryFuelType
        ? fuelPriceYen
        : getFuelPriceYen(vehicle)
    return sum + Math.round((distanceKm / fuelKmL) * unitPrice)
  }, 0)

  const admission = calculateTotalAdmissionCost(
    admissionFeesPerPerson,
    request.people
  )

  return {
    fuel,
    toll: tollYen * vehicleCount,
    parking: parkingYen * vehicleCount,
    admission,
  }
}

export function sumCostBreakdown(breakdown: CostBreakdown): number {
  return breakdown.fuel + breakdown.toll + breakdown.parking + breakdown.admission
}
