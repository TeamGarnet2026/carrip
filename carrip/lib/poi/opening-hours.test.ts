import { describe, expect, it } from 'vitest'
import {
  isVisitableOnTrip,
  pickOpeningHours,
  tripDatesQuerySchema,
  tripWeekdays,
  weekdayOf,
  type OpeningHours,
} from '@/lib/poi/opening-hours'

/** 指定した曜日だけ 9:00〜17:00 で営業する */
function openOn(...weekdays: number[]): OpeningHours {
  return {
    periods: weekdays.map((day) => ({
      open: { day, hour: 9, minute: 0 },
      close: { day, hour: 17, minute: 0 },
    })),
  }
}

// 2026-12-07 は月曜日
const MONDAY = '2026-12-07'
const SATURDAY = '2026-12-12'
const SUNDAY = '2026-12-13'

describe('weekdayOf / tripWeekdays', () => {
  it('returns the weekday regardless of the time zone', () => {
    expect(weekdayOf(MONDAY)).toBe(1)
    expect(weekdayOf('2026-12-06')).toBe(0)
    expect(weekdayOf('invalid')).toBeNull()
  })

  it('lists weekdays for each trip day and wraps around the week', () => {
    expect(tripWeekdays({ departureDate: SATURDAY, days: 3 })).toEqual([6, 0, 1])
    expect(tripWeekdays({ departureDate: MONDAY, days: 1 })).toEqual([1])
  })
})

describe('isVisitableOnTrip', () => {
  it('excludes places closed on the trip day (定休日)', () => {
    // 月曜定休（火〜日のみ営業）
    const place = { openingHours: openOn(0, 2, 3, 4, 5, 6) }
    expect(isVisitableOnTrip(place, { departureDate: MONDAY, days: 1 })).toBe(false)
    expect(isVisitableOnTrip(place, { departureDate: SATURDAY, days: 1 })).toBe(true)
  })

  it('keeps places that are open on at least one day of a multi-day trip', () => {
    const place = { openingHours: openOn(2) } // 火曜のみ
    expect(isVisitableOnTrip(place, { departureDate: MONDAY, days: 1 })).toBe(false)
    expect(isVisitableOnTrip(place, { departureDate: MONDAY, days: 2 })).toBe(true)
  })

  it('keeps places without opening hours data (parks, shrines, ...)', () => {
    expect(isVisitableOnTrip({}, { departureDate: MONDAY, days: 1 })).toBe(true)
    expect(
      isVisitableOnTrip({ openingHours: { periods: [] } }, { departureDate: MONDAY, days: 1 })
    ).toBe(true)
  })

  it('treats a period without close as open 24 hours', () => {
    const place = { openingHours: { periods: [{ open: { day: 0, hour: 0, minute: 0 } }] } }
    expect(isVisitableOnTrip(place, { departureDate: MONDAY, days: 1 })).toBe(true)
  })

  it('does not count only the after-midnight tail of the previous day', () => {
    // 日曜 18:00〜月曜 0:30 の営業は、月曜に 30 分しか掛からないので月曜の営業とはみなさない
    const lateNight = {
      openingHours: {
        periods: [{ open: { day: 0, hour: 18, minute: 0 }, close: { day: 1, hour: 0, minute: 30 } }],
      },
    }
    expect(isVisitableOnTrip(lateNight, { departureDate: MONDAY, days: 1 })).toBe(false)
  })

  it('handles periods that wrap from Saturday to Sunday', () => {
    const place = {
      openingHours: {
        periods: [{ open: { day: 6, hour: 20, minute: 0 }, close: { day: 0, hour: 6, minute: 0 } }],
      },
    }
    // 日曜 0:00〜6:00 の 6 時間営業として扱う
    expect(isVisitableOnTrip(place, { departureDate: SUNDAY, days: 1 })).toBe(true)
    expect(isVisitableOnTrip(place, { departureDate: MONDAY, days: 1 })).toBe(false)
  })

  it('excludes permanently or temporarily closed places', () => {
    const trip = { departureDate: MONDAY, days: 1 }
    expect(isVisitableOnTrip({ businessStatus: 'CLOSED_PERMANENTLY' }, trip)).toBe(false)
    expect(isVisitableOnTrip({ businessStatus: 'CLOSED_TEMPORARILY' }, trip)).toBe(false)
    expect(isVisitableOnTrip({ businessStatus: 'OPERATIONAL' }, trip)).toBe(true)
  })
})

describe('pickOpeningHours', () => {
  it('keeps only periods from the Places API response', () => {
    expect(
      pickOpeningHours({
        openNow: true,
        periods: [
          { open: { day: 1, hour: 9, minute: 0, date: {} }, close: { day: 1, hour: 17, minute: 0 } },
        ],
        weekdayDescriptions: ['月曜日: 9時00分～17時00分'],
      })
    ).toEqual({
      periods: [{ open: { day: 1, hour: 9, minute: 0 }, close: { day: 1, hour: 17, minute: 0 } }],
    })
    expect(pickOpeningHours(undefined)).toBeUndefined()
    expect(pickOpeningHours({ periods: [] })).toBeUndefined()
  })
})

describe('tripDatesQuerySchema', () => {
  it('returns trip dates only when both date and days are given', () => {
    expect(tripDatesQuerySchema.parse({ date: MONDAY, days: '2' })).toEqual({
      departureDate: MONDAY,
      days: 2,
    })
    expect(tripDatesQuerySchema.parse({ date: MONDAY })).toBeUndefined()
    expect(tripDatesQuerySchema.parse({})).toBeUndefined()
    expect(() => tripDatesQuerySchema.parse({ date: '12/07', days: '1' })).toThrow()
  })
})
