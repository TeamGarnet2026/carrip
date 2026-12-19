import { AppShell } from '@/components/layout/app-shell'
import { SpotPickerPanel } from '@/components/plan/spot-picker-panel'
import { getUserWithTimeout } from '@/utils/supabase/get-user'
import { createClient } from '@/utils/supabase/server'

type SpotPickerPageProps = {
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

export default async function SpotPickerPage({ params }: SpotPickerPageProps) {
  const [{ id }, email] = await Promise.all([params, loadUserEmail()])

  return (
    <AppShell variant="entry" email={email}>
      <SpotPickerPanel planId={id} />
    </AppShell>
  )
}
