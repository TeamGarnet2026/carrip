import { z } from 'zod'

/**
 * 行き先候補の運用フィルター（仕様書 POI候補選定フロー Step4）。
 * Places API の regularOpeningHours（曜日ごとの営業時間帯）と businessStatus から、
 * 旅行日に訪問できるかを判定する。
 *
 * - 営業時間の情報がない場所（公園・神社など）は「訪問できる」とみなす
 * - 祝日・臨時休業は Places の通常営業時間に含まれないため判定しない
 */

/** Places API の曜日（0 = 日曜 … 6 = 土曜）と時刻 */
export type OpeningHoursPoint = {
  day?: number
  hour?: number
  minute?: number
}

export type OpeningHoursPeriod = {
  open?: OpeningHoursPoint
  /** 24時間営業の場合は close がない */
  close?: OpeningHoursPoint
}

export type OpeningHours = {
  periods?: OpeningHoursPeriod[]
}

/** 営業していないと判断する businessStatus */
const CLOSED_BUSINESS_STATUSES = new Set(['CLOSED_PERMANENTLY', 'CLOSED_TEMPORARILY'])

const MINUTES_PER_DAY = 24 * 60
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY

/** 前日の深夜営業の続き（例: 0:00〜2:00）だけでは「その日に営業」とみなさない */
const MIN_OPEN_MINUTES_PER_DAY = 60

export type TripDates = {
  /** YYYY-MM-DD */
  departureDate: string
  days: number
}

function toMinuteOfWeek(point: OpeningHoursPoint): number | null {
  if (point.day == null) return null
  return point.day * MINUTES_PER_DAY + (point.hour ?? 0) * 60 + (point.minute ?? 0)
}

/** 指定した曜日に、営業している時間（分）を合計する */
function openMinutesOnWeekday(hours: OpeningHours, weekday: number): number {
  const dayStart = weekday * MINUTES_PER_DAY
  const dayEnd = dayStart + MINUTES_PER_DAY
  let total = 0

  for (const period of hours.periods ?? []) {
    if (!period.open) continue
    const start = toMinuteOfWeek(period.open)
    if (start == null) continue

    // close がない = 24時間営業
    if (!period.close) return MINUTES_PER_DAY

    let end = toMinuteOfWeek(period.close)
    if (end == null) continue
    // 週をまたぐ（土曜夜〜日曜朝など）場合は翌週側に伸ばす
    if (end <= start) end += MINUTES_PER_WEEK

    // 週をまたいだ区間も拾えるよう、1週ずらした位置とも重なりを見る
    for (const offset of [0, MINUTES_PER_WEEK]) {
      const overlapStart = Math.max(start, dayStart + offset)
      const overlapEnd = Math.min(end, dayEnd + offset)
      if (overlapEnd > overlapStart) total += overlapEnd - overlapStart
    }
  }

  return total
}

/** YYYY-MM-DD の曜日（タイムゾーンに左右されないよう UTC で計算） */
export function weekdayOf(date: string): number | null {
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.getUTCDay()
}

/** 旅行日（出発日から days 日分）の曜日の一覧 */
export function tripWeekdays(trip: TripDates): number[] {
  const first = weekdayOf(trip.departureDate)
  if (first == null) return []
  const days = Math.max(1, Math.min(7, Math.floor(trip.days)))
  return Array.from({ length: days }, (_, index) => (first + index) % 7)
}

export type VisitablePlace = {
  openingHours?: OpeningHours
  businessStatus?: string
}

/**
 * 旅行日のうち1日でも営業していれば訪問できるとみなす。
 * 営業時間が不明な場所は除外しない。
 */
export function isVisitableOnTrip(place: VisitablePlace, trip: TripDates): boolean {
  if (place.businessStatus && CLOSED_BUSINESS_STATUSES.has(place.businessStatus)) {
    return false
  }

  const periods = place.openingHours?.periods
  if (!periods || periods.length === 0) return true

  const weekdays = tripWeekdays(trip)
  if (weekdays.length === 0) return true

  return weekdays.some(
    (weekday) => openMinutesOnWeekday(place.openingHours!, weekday) >= MIN_OPEN_MINUTES_PER_DAY
  )
}

/** Places API の regularOpeningHours から、判定に使う periods だけを取り出す */
export function pickOpeningHours(raw: unknown): OpeningHours | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const periods = (raw as { periods?: unknown }).periods
  if (!Array.isArray(periods) || periods.length === 0) return undefined
  return {
    periods: periods.map((period: OpeningHoursPeriod) => ({
      ...(period.open ? { open: pickPoint(period.open) } : {}),
      ...(period.close ? { close: pickPoint(period.close) } : {}),
    })),
  }
}

function pickPoint(point: OpeningHoursPoint): OpeningHoursPoint {
  return { day: point.day, hour: point.hour, minute: point.minute }
}

/** API のクエリ（date=YYYY-MM-DD&days=N）。どちらかがなければ判定しない */
export const tripDatesQuerySchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    days: z.coerce.number().int().min(1).max(7).optional(),
  })
  .transform(({ date, days }): TripDates | undefined =>
    date && days ? { departureDate: date, days } : undefined
  )
