import type { NextConfig } from 'next'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  turbopack: {
    root: projectRoot,
  },
  // GOOGLE_CLOUD_API_KEY（Places / Routes 用）はサーバー専用。
  // ブラウザのマップ表示には、リファラー制限付きの NEXT_PUBLIC_GOOGLE_MAPS_API_KEY を別に用意する
}

export default nextConfig
