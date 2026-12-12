import { COST_ITEMS } from '@/components/route/cost-bar'
import { formatYen } from '@/lib/format'
import { deltaTextClass, formatYenDelta, type CostDiff } from '@/lib/routes/cost-diff'
import { describeCostSources } from '@/lib/routes/cost-sources'
import type { RouteCandidate } from '@/lib/routes/types'

type CostTilesProps = {
  route: Pick<RouteCandidate, 'cost_breakdown' | 'cost_sources' | 'stops' | 'total_distance_km'>
  people: number
  /** 燃料費の計算に使った実効燃費（km/L、EV は電費 km/kWh）。わかるときだけ燃料費の補足に出す */
  fuelKmL?: number
  /** 直前の編集からの差分。指定すると増加を赤・減少を緑で表示する */
  diff?: CostDiff | null
}

/** 燃料費・高速・駐車・入場の4つのタイル（金額 + 根拠の一言） */
export function CostTiles({ route, people, fuelKmL, diff }: CostTilesProps) {
  const sources = describeCostSources(route.cost_sources)
  const efficiencyUnit = route.cost_sources?.fuel === 'ev_fixed' ? 'km/kWh' : 'km/L'
  const touristStops = route.stops.filter((stop) => !stop.is_rest_stop).length
  const notes: Record<(typeof COST_ITEMS)[number]['key'], string> = {
    fuel: fuelKmL
      ? `${route.total_distance_km} km ÷ ${fuelKmL.toFixed(1)} ${efficiencyUnit}（実効）`
      : sources.fuel.label,
    toll: sources.toll.label,
    parking: touristStops > 0 ? `${touristStops}か所 · ${sources.parking.label}` : 'なし',
    admission: `${people}人分`,
  }

  return (
    <dl className="m-0 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {COST_ITEMS.map((item) => (
        <div key={item.key} className="rounded-xl bg-soft p-4">
          <dt className="flex items-center gap-1.5 text-[13px] text-ink-soft">
            <span className={`h-2 w-2 rounded-full ${item.bar}`} aria-hidden />
            {item.label}
          </dt>
          <dd className="mt-2 mb-0 text-xl font-semibold tabular-nums">
            {formatYen(route.cost_breakdown[item.key])}
            {diff != null && diff[item.key] !== 0 && (
              <span className={`ml-2 text-xs font-medium ${deltaTextClass(diff[item.key])}`}>
                {formatYenDelta(diff[item.key])}
              </span>
            )}
          </dd>
          <dd className="mt-1 mb-0 truncate text-xs text-muted">{notes[item.key]}</dd>
        </div>
      ))}
    </dl>
  )
}
