import { describe, expect, it } from 'vitest'
import { buildCostBreakdown } from '@/lib/routes/cost-estimate'
import { EV_ELECTRICITY_YEN_PER_KWH } from '@/lib/routes/fuel'
import type { RouteGenerateRequest } from '@/lib/routes/types'

const baseRequest: RouteGenerateRequest = {
  origin: '京都駅',
  prefecture: ['愛知県'],
  departure_date: '2026-06-08',
  days: 2,
  people: 4,
  vehicle: { type: 'compact' },
}

describe('buildCostBreakdown admission', () => {
  it('calculates admission as sum of per-person fees multiplied by people', () => {
    const breakdown = buildCostBreakdown(baseRequest, 100, 2000, [800, 0, 500], 1500)

    expect(breakdown.admission).toBe(5200)
    expect(breakdown.parking).toBe(1500)
  })

  it('treats missing admission data as 0 yen', () => {
    const breakdown = buildCostBreakdown(baseRequest, 100, 2000, [0, 0], 0)

    expect(breakdown.admission).toBe(0)
  })
})

describe('buildCostBreakdown EV', () => {
  it('uses the electricity unit price (yen/kWh) with km/kWh efficiency', () => {
    const breakdown = buildCostBreakdown(
      { ...baseRequest, vehicle: { type: 'ev', fuel_km_l: 7 } },
      100,
      0
    )

    // 実効電費 7 km/kWh × 0.85 = 5.95 km/kWh
    // 100 km ÷ 5.95 km/kWh × 31 円/kWh ≒ 521 円（ガソリン単価で計算すると約 2,800 円になる）
    expect(breakdown.fuel).toBe(Math.round((100 / (7 * 0.85)) * EV_ELECTRICITY_YEN_PER_KWH))
    expect(breakdown.fuel).toBe(521)
  })
})
