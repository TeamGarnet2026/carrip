import type { RouteGenerateRequest } from '@/lib/routes/types'
import { calculateTotalAdmissionCost } from '@/lib/google/admission-fee'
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
  // 実効燃費 = カタログ燃費 × 車種係数 × 道路係数 × 季節係数
  const fuelKmL = getEffectiveFuelEfficiency(request.vehicle)
  const unitPrice = fuelPriceYen ?? getFuelPriceYen(request.vehicle)
  const fuel = Math.round((distanceKm / fuelKmL) * unitPrice)
  const admission = calculateTotalAdmissionCost(
    admissionFeesPerPerson,
    request.people
  )

  return {
    fuel,
    toll: tollYen,
    parking: parkingYen,
    admission,
  }
}

export function sumCostBreakdown(breakdown: CostBreakdown): number {
  return breakdown.fuel + breakdown.toll + breakdown.parking + breakdown.admission
}
