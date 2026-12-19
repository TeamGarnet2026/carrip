import { AppShell } from '@/components/layout/app-shell'
import { RoutesListPanel } from '@/components/plan/routes-list-panel'
import { getUserWithTimeout } from '@/utils/supabase/get-user'
import { createClient } from '@/utils/supabase/server'

export const runtime = 'edge'

type RouteCandidatesPageProps = {
  params: Promise<{ id: string }>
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

export default async function RouteCandidatesPage({
  params,
}: RouteCandidatesPageProps) {
  const [{ id }, email] = await Promise.all([params, loadUserEmail()])

  return (
    <AppShell email={email}>
      <RoutesListPanel planId={id} />
    </AppShell>
  )
}
