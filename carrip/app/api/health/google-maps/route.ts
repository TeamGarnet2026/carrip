import { NextResponse } from 'next/server'
import { checkGoogleMapsHealth } from '@/lib/google/maps-health'

// 呼ぶたびに有料の Places 検索が走り、キー設定の状態も漏れるため開発環境だけで使う
export async function GET() {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  try {
    const health = await checkGoogleMapsHealth()
    return NextResponse.json(health, { status: health.ok ? 200 : 503 })
  } catch (error) {
    console.error('GET /api/health/google-maps failed:', error)
    return NextResponse.json(
      {
        ok: false,
        message: 'Google Maps の診断に失敗しました',
        fix_steps: ['GOOGLE_CLOUD_API_KEY を確認してください'],
      },
      { status: 500 }
    )
  }
}
