import { describe, expect, it } from 'vitest'
import { syncVehiclesForPeople } from '@/lib/plan/vehicle'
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

describe('multi-vehicle capacity and cost', () => {
  it('adds vehicles when people exceed capacity and trims when reduced', () => {
    // 軽自動車(4人) で 6人 → 2台（合計8人）
    const twoKei = syncVehiclesForPeople([{ type: 'kei' }], 6)
    expect(twoKei).toHaveLength(2)

    // ミニバン(7人) に変えると 6人は 1台で収まる
    const oneMinivan = syncVehiclesForPeople([{ type: 'minivan' }, { type: 'kei' }], 6)
    expect(oneMinivan).toHaveLength(1)

    // 小型車(5人) + 軽自動車(4人) = 9人 で 10人 → 3台目を追加
    const threeCars = syncVehiclesForPeople([{ type: 'compact' }, { type: 'kei' }], 10)
    expect(threeCars).toHaveLength(3)

    // カスタム(2人乗り) で 5人 → 3台（合計6人）
    const customCars = syncVehiclesForPeople([{ type: 'custom', capacity: 2, fuel_km_l: 15, fuel_type: 'regular' }], 5)
    expect(customCars).toHaveLength(3)
  })

  it('multiplies fuel, toll, and parking by vehicle count while keeping admission per person', () => {
    const single = buildCostBreakdown(
      { ...baseRequest, people: 6, vehicle: { type: 'compact' }, vehicles: [{ type: 'compact' }] },
      100,
      2000,
      [500],
      1000
    )
    const double = buildCostBreakdown(
      {
        ...baseRequest,
        people: 6,
        vehicle: { type: 'compact' },
        vehicles: [{ type: 'compact' }, { type: 'compact' }],
      },
      100,
      2000,
      [500],
      1000
    )

    expect(double.fuel).toBe(single.fuel * 2)
    expect(double.toll).toBe(4000)
    expect(double.parking).toBe(2000)
    expect(double.admission).toBe(3000)
  })
})
