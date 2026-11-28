-- POI を作成者ごとに分け、他人のプランに表示される地点を書き換えられないようにする
--
-- 以前は認証済みユーザーなら誰でも任意の名前・座標で pois に INSERT でき、
-- 保存処理は google_place_id が一致する既存行をそのまま再利用していた。
-- そのため、先に偽の POI を登録すると、他のユーザーの保存プランや共有ページに
-- 偽の名前・座標が表示されてしまっていた。

ALTER TABLE public.pois
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.pois
  ALTER COLUMN created_by SET DEFAULT auth.uid();

-- 同じ google_place_id をユーザーごとに持てるよう、google_place_id 単独の一意制約・一意索引を外す
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.conrelid = 'public.pois'::regclass
      AND c.contype = 'u'
      AND array_length(c.conkey, 1) = 1
      AND a.attname = 'google_place_id'
  LOOP
    EXECUTE format('ALTER TABLE public.pois DROP CONSTRAINT %I', r.conname);
  END LOOP;

  FOR r IN
    SELECT i.indexrelid::regclass::text AS index_name
    FROM pg_index i
    JOIN pg_attribute a
      ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
    WHERE i.indrelid = 'public.pois'::regclass
      AND i.indisunique
      AND NOT i.indisprimary
      AND i.indnatts = 1
      AND a.attname = 'google_place_id'
  LOOP
    EXECUTE format('DROP INDEX IF EXISTS %s', r.index_name);
  END LOOP;
END;
$$;

CREATE INDEX IF NOT EXISTS pois_created_by_google_place_id_idx
  ON public.pois (created_by, google_place_id);

DROP POLICY IF EXISTS "pois_insert_authenticated" ON public.pois;
DROP POLICY IF EXISTS "pois_insert_own" ON public.pois;
CREATE POLICY "pois_insert_own"
  ON public.pois FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());
