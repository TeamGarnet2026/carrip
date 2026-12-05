/**
 * 日程分割（仕様書 FR-01「日程分割」/ ルート生成アルゴリズム）。
 * 旅行日数 ≥ 2 のとき、立ち寄り順を保ったまま地点を日ごとに振り分ける。
 *
 * - 各日の所要時間（運転 + 滞在）ができるだけ均等になるように区切る
 * - 1日の運転が 12 時間を超える日は overLimitDays として返す（画面で注意を出す）
 * - 宿泊施設は扱わない（FR-11 はスコープ外）。2日目以降は前日の最後の地点から出発する想定
 */

/** 1日の運転時間の上限（分） */
export const MAX_DRIVE_MINUTES_PER_DAY = 12 * 60

export type DaySplitInput = {
  /** 各地点に着くまでの運転時間（分）。stops と同じ長さ */
  driveMinutes: number[]
  /** 各地点の滞在時間（分）。stops と同じ長さ */
  stayMinutes: number[]
  /** 往復ルートで最後の地点から出発地に戻る運転時間（分） */
  returnDriveMinutes?: number
  days: number
}

export type DaySplitResult = {
  /** 各地点が何日目か（1始まり）。stops と同じ長さ */
  dayOfStop: number[]
  /** 日ごとの運転時間（分）。往復の帰り道は最終日に含める */
  driveMinutesByDay: number[]
  /** 運転が MAX_DRIVE_MINUTES_PER_DAY を超える日（1始まり） */
  overLimitDays: number[]
}

/**
 * 地点を連続した k 個のグループに分け、グループの合計の最大値が最小になる区切りを求める（線形分割）。
 * 地点数は多くても十数件のため、O(k·n²) の動的計画法で十分速い。
 */
function linearPartition(costs: number[], groups: number): number[] {
  const n = costs.length
  const prefix = [0]
  for (const cost of costs) prefix.push(prefix.at(-1)! + cost)
  const sum = (from: number, to: number) => prefix[to] - prefix[from]

  // best[g][i]: 先頭 i 件を g グループに分けたときの最大グループ合計の最小値
  const best: number[][] = Array.from({ length: groups + 1 }, () =>
    new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY)
  )
  const cut: number[][] = Array.from({ length: groups + 1 }, () => new Array<number>(n + 1).fill(0))
  best[0][0] = 0

  for (let g = 1; g <= groups; g += 1) {
    for (let i = g; i <= n; i += 1) {
      for (let j = g - 1; j < i; j += 1) {
        const candidate = Math.max(best[g - 1][j], sum(j, i))
        if (candidate < best[g][i]) {
          best[g][i] = candidate
          cut[g][i] = j
        }
      }
    }
  }

  // 区切り位置から、各地点の日（1始まり）を復元する
  const dayOfStop = new Array<number>(n).fill(1)
  let end = n
  for (let g = groups; g >= 1; g -= 1) {
    const start = cut[g][end]
    for (let i = start; i < end; i += 1) dayOfStop[i] = g
    end = start
  }
  return dayOfStop
}

export function splitStopsByDay(input: DaySplitInput): DaySplitResult {
  const n = input.driveMinutes.length
  const returnDrive = input.returnDriveMinutes ?? 0
  // 地点が日数より少ないときは、地点のある日までにする
  const groups = Math.max(1, Math.min(Math.floor(input.days), n))

  const costs = input.driveMinutes.map((drive, index) => drive + (input.stayMinutes[index] ?? 0))
  if (n > 0) costs[n - 1] += returnDrive

  const dayOfStop = n === 0 ? [] : groups === 1 ? new Array<number>(n).fill(1) : linearPartition(costs, groups)

  const driveMinutesByDay = new Array<number>(groups).fill(0)
  dayOfStop.forEach((day, index) => {
    driveMinutesByDay[day - 1] += input.driveMinutes[index]
  })
  driveMinutesByDay[groups - 1] += returnDrive

  const overLimitDays = driveMinutesByDay
    .map((minutes, index) => (minutes > MAX_DRIVE_MINUTES_PER_DAY ? index + 1 : null))
    .filter((day): day is number => day != null)

  return { dayOfStop, driveMinutesByDay, overLimitDays }
}

/** 出発日（YYYY-MM-DD）から day 日目の日付（YYYY-MM-DD） */
export function dateOfTripDay(departureDate: string, day: number): string | null {
  const parsed = new Date(`${departureDate}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return null
  parsed.setUTCDate(parsed.getUTCDate() + day - 1)
  return parsed.toISOString().slice(0, 10)
}
