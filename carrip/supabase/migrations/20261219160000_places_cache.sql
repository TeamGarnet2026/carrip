-- Places API の検索結果・詳細取得結果の永続キャッシュ
-- Google Places の無料枠（月1,000回 / 32回/日）を節約するため、検索クエリや
-- place_id 単位の結果を JSON で保存し、TTL 内は API を再呼び出ししない。
-- 読み書きはサーバー（service_role）のみ。value には公開地点の検索結果だけを入れる。
CREATE TABLE IF NOT EXISTS public.places_cache (
  cache_key text PRIMARY KEY,
  value jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS places_cache_expires_at_idx
  ON public.places_cache (expires_at);

COMMENT ON TABLE public.places_cache IS
  'Places API 結果のサーバー側キャッシュ（検索結果・地図座標・入場料・駐車場情報）。TTL 切れは再取得時に UPSERT で上書き。';

ALTER TABLE public.places_cache ENABLE ROW LEVEL SECURITY;

-- 読み取りのみ許可（書き込みは service_role が RLS をバイパスして行う）
DROP POLICY IF EXISTS "places_cache_select_all" ON public.places_cache;
CREATE POLICY "places_cache_select_all"
  ON public.places_cache
  FOR SELECT
  TO anon, authenticated
  USING (true);
