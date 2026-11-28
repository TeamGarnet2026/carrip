import { NextResponse } from 'next/server'
import { publicErrorMessage } from '@/lib/api/errors'
import { enforceRateLimit } from '@/lib/api/rate-limit'
import { createClient } from '@/utils/supabase/server'
import { getShareByShortCode } from '@/lib/share/service'

type ShareParams = {
  params: Promise<{ short_code: string }>
}

export async function GET(request: Request, { params }: ShareParams) {
  // 共有コードの総当たりを防ぐ
  const limited = await enforceRateLimit(request, {
    name: 'share-view',
    limit: 30,
    windowSeconds: 60,
  })
  if (limited) return limited

  try {
    const { short_code } = await params
    const supabase = await createClient()
    const result = await getShareByShortCode(supabase, short_code)

    if (result.status === 'not_found') {
      return NextResponse.json(
        { error: 'ページが見つかりません', code: 'DR-AUTH-004' },
        { status: 404 }
      )
    }

    if (result.status === 'expired') {
      return NextResponse.json(
        {
          error:
            'この共有リンクは有効期限（7日）が切れています。幹事に新しいリンクを発行してもらってください。',
          code: 'DR-AUTH-003',
        },
        { status: 404 }
      )
    }

    return NextResponse.json(result)
  } catch (error) {
    const message =
      publicErrorMessage(error, '共有情報の取得に失敗しました')
    console.error('GET /api/share/[short_code] failed:', error)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
