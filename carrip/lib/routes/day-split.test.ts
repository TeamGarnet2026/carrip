import { describe, expect, it } from 'vitest'
import { dateOfTripDay, splitStopsByDay } from '@/lib/routes/day-split'

describe('splitStopsByDay', () => {
  it('puts every stop on day 1 for a day trip', () => {
    const result = splitStopsByDay({ driveMinutes: [60, 60], stayMinutes: [60, 60], days: 1 })
    expect(result.dayOfStop).toEqual([1, 1])
    expect(result.driveMinutesByDay).toEqual([120])
    expect(result.overLimitDays).toEqual([])
  })

  it('balances drive + stay time across days while keeping the order', () => {
    const result = splitStopsByDay({
      driveMinutes: [60, 60, 60, 60, 60, 60],
      stayMinutes: [60, 60, 60, 60, 60, 60],
      days: 3,
    })
    expect(result.dayOfStop).toEqual([1, 1, 2, 2, 3, 3])
    expect(result.driveMinutesByDay).toEqual([120, 120, 120])
  })

  it('accounts for a long first leg', () => {
    const result = splitStopsByDay({
      driveMinutes: [300, 30, 30, 30],
      stayMinutes: [60, 60, 60, 60],
      days: 2,
    })
    expect(result.dayOfStop).toEqual([1, 2, 2, 2])
  })

  it('adds the return drive to the last day', () => {
    const result = splitStopsByDay({
      driveMinutes: [60, 60],
      stayMinutes: [60, 60],
      returnDriveMinutes: 90,
      days: 2,
    })
    expect(result.driveMinutesByDay).toEqual([60, 150])
  })

  it('uses only as many days as there are stops', () => {
    const result = splitStopsByDay({ driveMinutes: [60], stayMinutes: [60], days: 3 })
    expect(result.dayOfStop).toEqual([1])
    expect(result.driveMinutesByDay).toEqual([60])
    expect(splitStopsByDay({ driveMinutes: [], stayMinutes: [], days: 2 }).dayOfStop).toEqual([])
  })

  it('reports days whose driving exceeds 12 hours', () => {
    const result = splitStopsByDay({
      driveMinutes: [13 * 60, 60],
      stayMinutes: [60, 60],
      days: 2,
    })
    expect(result.overLimitDays).toEqual([1])
  })
})

describe('dateOfTripDay', () => {
  it('returns the date of the n-th trip day across month boundaries', () => {
    expect(dateOfTripDay('2026-12-31', 1)).toBe('2026-12-31')
    expect(dateOfTripDay('2026-12-31', 2)).toBe('2027-01-01')
    expect(dateOfTripDay('bad', 2)).toBeNull()
  })
})
