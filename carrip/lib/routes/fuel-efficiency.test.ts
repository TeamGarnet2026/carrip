import { describe, expect, it } from 'vitest'
import { buildCostBreakdown } from '@/lib/routes/cost-estimate'
import {
  getCatalogFuelEfficiency,
  getEffectiveFuelEfficiency,
  getVehicleEfficiencyFactor,
} from '@/lib/routes/fuel-efficiency'

describe('getVehicleEfficiencyFactor', () => {
  it('uses the factors defined in the spec for each preset', () => {
    expect(getVehicleEfficiencyFactor('kei')).toBe(0.8)
    expect(getVehicleEfficiencyFactor('compact')).toBe(0.82)
    expect(getVehicleEfficiencyFactor('sedan')).toBe(0.82)
    expect(getVehicleEfficiencyFactor('minivan')).toBe(0.8)
    expect(getVehicleEfficiencyFactor('suv')).toBe(0.79)
    expect(getVehicleEfficiencyFactor('large')).toBe(0.78)
    expect(getVehicleEfficiencyFactor('ev')).toBe(0.85)
    expect(getVehicleEfficiencyFactor('custom')).toBe(0.82)
  })

  it('falls back to the custom factor for unknown types', () => {
    expect(getVehicleEfficiencyFactor('unknown')).toBe(0.82)
  })
})

describe('getEffectiveFuelEfficiency', () => {
  it('multiplies the catalog value by the vehicle factor', () => {
    expect(getEffectiveFuelEfficiency({ type: 'sedan', fuel_km_l: 16 })).toBeCloseTo(13.12)
    expect(getEffectiveFuelEfficiency({ type: 'custom', fuel_km_l: 20 })).toBeCloseTo(16.4)
    // EV は電費（km/kWh）を同じ係数式で補正する
    expect(getEffectiveFuelEfficiency({ type: 'ev', fuel_km_l: 7 })).toBeCloseTo(5.95)
  })

  it('uses the default catalog value when fuel_km_l is missing', () => {
    expect(getCatalogFuelEfficiency({ type: 'large' })).toBe(11)
    expect(getCatalogFuelEfficiency({ type: 'ev' })).toBe(7)
    expect(getCatalogFuelEfficiency({ type: 'unknown' })).toBe(15)
    expect(getEffectiveFuelEfficiency({ type: 'kei' })).toBeCloseTo(23 * 0.8)
  })
})

describe('buildCostBreakdown with effective fuel efficiency', () => {
  it('calculates fuel cost from the effective efficiency', () => {
    const breakdown = buildCostBreakdown(
      {
        origin: '京都駅',
        prefecture: ['京都府'],
        departure_date: '2026-12-20',
        days: 1,
        people: 2,
        vehicle: { type: 'sedan', fuel_km_l: 16 },
      },
      100,
      0,
      [],
      0,
      175
    )

    // 100 km ÷（16 × 0.82）km/L × 175 円/L
    expect(breakdown.fuel).toBe(Math.round((100 / (16 * 0.82)) * 175))
    expect(breakdown.fuel).toBe(1334)
  })
})
