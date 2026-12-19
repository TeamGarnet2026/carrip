-- 共有リンクの閲覧を RPC 経由に限定する
--
-- 以前は shares / routes / route_stops / trips の「共有中なら anon も SELECT 可」ポリシーにより、
-- anon key だけで期限内の全共有（short_code・created_by）と、共有中 trip の全カラム
-- （owner_id・origin・vehicle_json など）を一覧取得できてしまっていた。
-- short_code を知っている人だけが、表示に必要なカラムだけを取得できるようにする。

DROP POLICY IF EXISTS "shares_select_public" ON public.shares;
DROP POLICY IF EXISTS "routes_select_shared" ON public.routes;
DROP POLICY IF EXISTS "route_stops_select_shared" ON public.route_stops;
DROP POLICY IF EXISTS "trips_select_shared" ON public.trips;

-- ポリシーから参照されなくなったヘルパー。anon から存在確認に使われないよう権限も外す
REVOKE EXECUTE ON FUNCTION public.is_route_publicly_shared(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_trip_publicly_shared(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.user_owns_trip(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_owns_route(uuid) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.get_shared_trip(p_short_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_share public.shares%ROWTYPE;
BEGIN
  IF p_short_code IS NULL OR p_short_code !~ '^[a-z0-9]{8,32}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_share
  FROM public.shares
  WHERE short_code = p_short_code
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_share.expires_at <= now() THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'share', jsonb_build_object('expires_at', v_share.expires_at),
    'route', (
      SELECT jsonb_build_object(
        'total_distance_km', r.total_distance_km,
        'total_duration_min', r.total_duration_min,
        'total_cost', r.total_cost,
        'cost_per_person', r.cost_per_person,
        'cost_breakdown_json', r.cost_breakdown_json
      )
      FROM public.routes r
      WHERE r.id = v_share.route_id
    ),
    'trip', (
      SELECT jsonb_build_object(
        'origin', t.origin,
        'prefecture', t.prefecture,
        'departure_date', t.departure_date,
        'days', t.days,
        'people', t.people
      )
      FROM public.routes r
      JOIN public.trips t ON t.id = r.trip_id
      WHERE r.id = v_share.route_id
    ),
    'stops', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'stop_order', s.stop_order,
          'stay_minutes', s.stay_minutes,
          'parking_cost', s.parking_cost,
          'admission_fee', s.admission_fee,
          'pois', CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object(
            'google_place_id', p.google_place_id,
            'name', p.name,
            'lat', p.lat,
            'lng', p.lng,
            'prefecture', p.prefecture,
            'category', p.category,
            'rating', p.rating
          ) END
        )
        ORDER BY s.stop_order
      )
      FROM public.route_stops s
      LEFT JOIN public.pois p ON p.id = s.poi_id
      WHERE s.route_id = v_share.route_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_shared_trip(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_trip(text) TO anon, authenticated;
