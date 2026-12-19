import { Suspense } from 'react'
import { AppShell } from '@/components/layout/app-shell'
import { PlanWizard } from '@/components/plan/plan-wizard'
import { parseOriginPlaceParams } from '@/lib/plan/origin-params'
import { PREFECTURE_META } from '@/lib/plan/prefecture-meta'
import { getUserWithTimeout } from '@/utils/supabase/get-user'
import { createClient } from '@/utils/supabase/server'

type PlanNewPageProps = {
  searchParams: Promise<{
    step?: string
    origin?: string
    origin_lat?: string
    origin_lng?: string
    origin_pref?: string
    date?: string
    days?: string
    people?: string
    vehicle?: string
    prefecture?: string
  }>
}

function restorePlanWizardStep(step: number): number {
  if (!Number.isFinite(step)) return 1
  return Math.min(4, Math.max(1, step))
}

function clampInt(raw: string | undefined, min: number, max: number): number | undefined {
  const value = Number.parseInt(raw ?? '', 10)
  if (!Number.isFinite(value)) return undefined
  return Math.min(max, Math.max(min, value))
}

/** トップのクイック入力・エリアから引き継いだ値（不正な値は無視する） */
function parseInitialValues(params: Awaited<PlanNewPageProps['searchParams']>) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') ? params.date : undefined
  const prefecture =
    params.prefecture && PREFECTURE_META[params.prefecture] ? [params.prefecture] : undefined
  const origin = params.origin?.trim().slice(0, 100) || undefined
  return {
    origin,
    originPlace: origin ? parseOriginPlaceParams(params) : undefined,
    departureDate: date,
    days: clampInt(params.days, 1, 7),
    people: clampInt(params.people, 1, 15),
    vehicleType: params.vehicle,
    prefecture,
  }
}

async function loadUserEmail(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await getUserWithTimeout(supabase)
    return user?.email ?? null
  } catch {
    return null
  }
}

export default async function PlanNewPage({ searchParams }: PlanNewPageProps) {
  const [params, email] = await Promise.all([searchParams, loadUserEmail()])
  const step = restorePlanWizardStep(Number(params.step ?? '1'))

  return (
    <AppShell email={email}>
      <Suspense fallback={<p className="text-sm text-muted">読み込み中…</p>}>
        <PlanWizard initialStep={step} initialValues={parseInitialValues(params)} />
      </Suspense>
    </AppShell>
  )
}
