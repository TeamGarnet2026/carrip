# Carrip セキュリティ問題定義書（2026-11 診断）

**プロジェクト名：** Carrip（カーリップ）
**作成日：** 2026-11-28（2026-12-18 更新：main の最新状態に合わせて PR を更新し、再診断の結果を反映）
**対象：** `carrip/`（Next.js アプリ）、`carrip/supabase/migrations/`（RLS・スキーマ）、依存パッケージ
**修正 PR：** [TeamGarnet2026/carrip#764](https://github.com/TeamGarnet2026/carrip/pull/764)（**未マージ**）
**関連ドキュメント：** [デプロイ手順](../deploy.md)、[障害対応フロー](../incident.md)

---

## 0. この文書の読み方

ソースコードと RLS を静的に診断して見つかった問題と、その解決方法をまとめた文書です。
コードの修正は PR #764 に入っていますが、**データベースと API キーの作業が終わるまでマージしないでください**。マージすると本番へ自動でデプロイされ、DB に新しい関数・列がない状態で新しいコードが動いてしまいます。

**データベース・API キーの責任者にお願いしたいこと**

1. 「4. 作業手順」の手順 A〜C を順番に実施する
2. 手順 D でマージし、本番で動作を確認する
3. 手順 E で古い API キーを無効にする

| 区分 | 件数 | 対応 |
|---|---|---|
| 高リスク | 4 件 | PR #764 で修正済み。うち 2 件は DB・API キーの作業が必要 |
| 中リスク | 4 件 | PR #764 で修正済み。うち 1 件は DB の作業が必要 |
| 低リスク・要確認 | 6 件 | 未対応（「5. 残っている課題」を参照） |

### 2026-12-18 時点の本番の状態

PR #764 が未マージのため、**本番（main）には H-2〜H-4・M-1〜M-4 の問題がまだ残っています**。ただし H-3 のうち、ルート生成・再計算の回数制限だけは別の PR（#766）で修正済みです。
本番 DB に関数 `get_shared_trip` はまだなく、H-1 のマイグレーションは未適用です。anon key で件数だけを確認したところ、期限内の共有は 0 件で、現時点で実際に漏れているデータはありません。ただし、**誰かが共有リンクを発行した時点から読める状態になります**。また #772 で共有の有効期限が 7 日から **30 日** に延びたため、読める期間も長くなっています。早めの対応をお願いします。

---

## 1. 高リスクの問題

### H-1. 共有中の旅行プランが、共有リンクを知らない人にも全件読めてしまう

| 項目 | 内容 |
|---|---|
| 場所 | `supabase/migrations/20260710140000_rls_policies.sql`（`shares_select_public`・`routes_select_shared`・`route_stops_select_shared`・`trips_select_shared`） |
| 影響 | 個人情報の漏えい（重大度 S1 相当） |
| DB 作業 | **必要**（マイグレーション `20261128120000_share_rpc_lockdown.sql`） |

**問題**

`shares` テーブルに「有効期限内なら anon も SELECT できる」ポリシーがあります。anon key はブラウザに埋め込まれていて誰でも取り出せるため、次のリクエストだけで、期限内の全共有の `short_code` と `created_by`（ユーザー ID）を一覧で取得できます。

```
GET https://<project>.supabase.co/rest/v1/shares?select=*
apikey: <anon key>
```

さらに `trips_select_shared` により、共有中の trip の**全カラム**（`owner_id`・`origin`（自宅住所の可能性がある）・`vehicle_json` など）も anon から読めます。共有リンクを知っている人だけが見られるという前提が成り立っていません。
共有の有効期限は 30 日（#772）なので、共有を発行したプランは最大 30 日間、誰からでも読める状態になります。

**解決方法**

- 上の 4 つのポリシーを削除し、anon がテーブルを直接読めないようにする
- 代わりに `SECURITY DEFINER` の関数 `get_shared_trip(p_short_code text)` を追加する。共有コードを指定したときだけ、共有ページの表示に必要な項目を返す（`owner_id`・`created_by`・`vehicle_json` は返さない）
- 使われなくなったヘルパー関数（`is_route_publicly_shared` など）の anon への実行権限を外す
- アプリは `lib/share/service.ts` からこの関数を呼ぶように変更する
- 共有コードの生成を `Math.random()` から暗号用の乱数（`crypto.getRandomValues`）に変える
- 共有取得 API（`/api/share/[short_code]`）に回数制限（1 分 30 回 / IP）を入れ、総当たりを防ぐ

---

### H-2. サーバー用の Google API キーがブラウザに公開されている可能性がある

| 項目 | 内容 |
|---|---|
| 場所 | `carrip/next.config.ts` |
| 影響 | API キーの不正利用による高額請求・無料枠の枯渇 |
| DB 作業 | 不要。**API キーの作業が必要**（「3. API キーの再発行」） |

**問題**

`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` が未設定のとき、サーバー用の `GOOGLE_CLOUD_API_KEY`（Places・Routes 用）がブラウザ向けの JavaScript に埋め込まれる設定になっていました。本番でこのキーが公開されていた場合、誰でも取り出して Places / Routes API を呼べます。

**解決方法**

- `next.config.ts` の流用処理を削除した（ビルド成果物にキーが含まれないことを確認済み）
- 地図表示には、HTTP リファラーで制限した**表示専用キー** `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` を別に用意する。未設定の場合、地図は OpenStreetMap で表示される
- **公開されていた可能性がある今の `GOOGLE_CLOUD_API_KEY` は作り直す**

---

### H-3. 有料 API を呼ぶエンドポイントに認証も回数制限もない

| 項目 | 内容 |
|---|---|
| 場所 | `app/api/routes/build`・`app/api/routes/recalculate`・`app/api/prices/toll`・`app/api/health/google-maps` |
| 影響 | スクリプトで連打されると Google / NAVITIME の請求が増える、無料枠を使い切る |
| DB 作業 | 不要 |

**問題**

上の API はログインなしで何回でも呼べます。中で Google Routes / Places や NAVITIME（RapidAPI）の有料 API を呼んでいます。`/api/health/google-maps` は呼ばれるたびに Places 検索を 1 回実行し、キーの設定状況も返します。

**解決方法**

| API | 制限（1 IP あたり） | 対応した PR |
|---|---|---|
| `POST /api/routes/build` | 1 分 5 回・1 時間 30 回（キャッシュに当たったときは数えない） | #766（マージ済み） |
| `POST /api/routes/recalculate` | 1 分 20 回・1 時間 200 回 | #766（マージ済み） |
| `GET /api/prices/toll` | 1 分 30 回 | #764 |
| `GET /api/health/google-maps` | 本番では 404（開発環境のみ有効） | #764 |

回数制限のカウンターは Upstash Redis に保存されます（未設定時はメモリ）。
なお、#766 の制限も「`X-Forwarded-For` の先頭の値」で利用者を区別しているため、M-4 の修正（#764）が入るまでは偽のヘッダーですり抜けられます。

---

### H-4. 依存パッケージに既知の脆弱性がある

| 項目 | 内容 |
|---|---|
| 場所 | `carrip/package.json` |
| 影響 | Middleware のすり抜け（認証チェックの回避）、DoS など |
| DB 作業 | 不要 |

**問題**

`npm audit --omit=dev` の結果、Critical 1 件・High 3 件がありました。

- `next@16.2.6`：Middleware / Proxy のバイパス（GHSA-6gpp-xcg3-4w24）、Server Actions の DoS など
- `xlsx@0.18.5`：プロトタイプ汚染・ReDoS（npm 版には修正版がない）
- `sharp`・`postcss`：`next` 経由の脆弱性

**解決方法**

- `next`・`eslint-config-next` を 16.4.6 に更新
- `xlsx` を SheetJS 公式 CDN 版 0.20.3 に置き換え（使っているのはガソリン価格バッチのみ）
- 更新後の Critical・High は 0 件。Moderate 5 件（`glob` / `minimatch`、開発時のツール経由）は残っている

---

## 2. 中リスクの問題

### M-1. ログイン後に外部サイトへ飛ばされる（オープンリダイレクト）

**問題：** ログイン画面の `redirectTo` は「`/` で始まり `//` で始まらない」かだけを見ていました。`/login?redirectTo=/\evil.com` はこのチェックを通り、ブラウザは `//evil.com` として解釈するため、ログイン直後に偽サイトへ誘導できます（フィッシングに悪用されるおそれ）。

**解決方法：** チェックを `lib/auth/safe-redirect.ts` に共通化し、login・signup・middleware の 3 か所で使うようにしました。`\`・制御文字・別オリジンになる値はすべて `/trips` に置き換えます（単体テストあり）。

### M-2. API のエラーレスポンスに内部のエラー文言が出る

**問題：** 多くの API が `error.message` をそのまま返していました。Supabase / Postgres のエラー本文（テーブル名・制約名など）や外部 API のエラーが利用者に見えます。

**解決方法：** 利用者に見せてよいエラーは `PublicError`（`lib/api/errors.ts`）で明示し、それ以外は決まった文言だけを返します。詳細はサーバーログ・Sentry にだけ残ります。

### M-3. 他人のプランに表示される地点（POI）を書き換えられる

| DB 作業 | **必要**（マイグレーション `20261128130000_pois_owned_by_creator.sql`） |
|---|---|

**問題：** `pois` テーブルは、ログインしていれば誰でも任意の名前・座標で INSERT できます（`WITH CHECK (true)`）。保存処理は `google_place_id` が一致する既存の行をそのまま再利用していました。そのため、悪意のあるユーザーが先に偽の POI を登録すると、他のユーザーの保存プランや共有ページに偽の名前・座標が表示されます。

**解決方法：**

- `pois` に `created_by` 列（既定値 `auth.uid()`）を追加し、INSERT は `created_by = auth.uid()` のときだけ許可する
- 同じ `google_place_id` をユーザーごとに持てるよう、`google_place_id` 単独の一意制約・一意索引を外す（存在する場合のみ）
- 保存処理は**自分が登録した POI だけ**を再利用する
- 既存の行は `created_by` が NULL になり、今後は再利用されない（既存プランの表示はそのまま）

### M-4. 回数制限をすり抜けられる

**問題：** 回数制限は `X-Forwarded-For` の先頭の値で利用者を区別していました。先頭の値は利用者が自由に書けるため、毎回違う値を送れば制限を回避できます。また、メモリのカウンターが増え続けていました。

**解決方法：** `x-vercel-forwarded-for` → `x-real-ip` → `X-Forwarded-For` の末尾（直前のプロキシが付けた値）の順で使うようにしました。メモリのカウンターは 1 万件を超えたら期限切れの分を捨てます。

---

## 3. API キーの再発行

H-2 のとおり、今の `GOOGLE_CLOUD_API_KEY` は本番でブラウザに公開されていた可能性があります。**作り直して、古いキーは無効にしてください。**
サーバー用と地図表示用でキーを分け、それぞれ下の表のとおりに制限をかけます。

| | サーバー用（新しい `GOOGLE_CLOUD_API_KEY`） | 地図表示用（新規 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`） |
|---|---|---|
| 使う場所 | Next.js の API（サーバー側）だけ | ブラウザの地図表示 |
| 公開 | **非公開**（ブラウザに出さない） | 公開される（HTML / JS に含まれる） |
| アプリケーションの制限 | なし（Vercel は送信元 IP が固定でないため） | **ウェブサイト（HTTP リファラー）**：`https://<本番ドメイン>/*`、`https://*-<Vercel のチーム名>.vercel.app/*`（プレビュー用）、`http://localhost:3000/*` |
| API の制限 | **Places API (New)・Routes API** のみ | **Maps JavaScript API** のみ |
| Vercel の設定先 | Production・Preview | Production・Preview |

> ⚠️ サーバー用キーに HTTP リファラーの制限をかけると、サーバーからの呼び出しが拒否されます（サーバーはリファラーを送らないため）。サーバー用キーは「API の制限」で守ってください。

### 手順

1. **Google Cloud Console → API とサービス → 認証情報** で、上の表のとおりにキーを 2 つ作成する
2. **Google Cloud → お支払い → 予算とアラート** で、予算アラート（月 $150、要件定義書 5-5）が有効か確認する。あわせて **Places API (New) / Routes API の「割り当て」** で 1 日あたりの上限を設定すると、万一キーが漏れても請求額を抑えられる
3. **Vercel → Settings → Environment Variables** で次を設定する（Production・Preview の両方）
   - `GOOGLE_CLOUD_API_KEY`：新しいサーバー用キーに置き換える
   - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`：地図表示用キーを追加する
4. 開発メンバーの `carrip/.env.local` 用に、新しいキーを安全な方法（パスワード管理ツールなど。Slack や GitHub に貼らない）で共有する
5. **古い `GOOGLE_CLOUD_API_KEY` は、手順 D のデプロイと動作確認が終わってから削除する**（先に削除すると、今動いている本番が止まる）

### ほかのキーについて

| キー | 再発行 | 理由 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 不要 | もともと公開する前提のキー。H-1 の修正で、anon key だけでは共有データを読めなくなる |
| `SUPABASE_SERVICE_ROLE_KEY` | 不要 | GitHub Actions の Secrets のみで使用。コード・履歴への流出は見つかっていない |
| `RAPIDAPI_KEY`・`UPSTASH_REDIS_REST_TOKEN` | 不要 | サーバー側でのみ使用。流出は見つかっていない |
| `NEXT_PUBLIC_SENTRY_DSN` | 不要 | 公開する前提の値 |

> コミット履歴に `.env` 系のファイルや API キーらしき文字列がないことは確認済みです。

---

## 4. 作業手順（データベース・API キーの責任者向け）

**順番が重要です。** マイグレーションを適用すると、古いコードの共有ページは表示できなくなります（古いコードはテーブルを直接読むため）。逆に新しいコードを先にデプロイすると、共有ページとプラン保存が失敗します。
**手順 C（DB 適用）と手順 D（マージ）は、間を空けずに続けて実施してください。** アクセスの少ない時間帯がおすすめです。

### 手順 A. API キーを準備する

「3. API キーの再発行」の手順 1〜4 を実施します（古いキーはまだ削除しない）。

### 手順 B. Supabase CLI を準備する

`carrip/` フォルダで実行します。Supabase CLI v3 を使うため、`config.toml` は PR #764 で v3 の形式（`[local_smtp]`）に直してあります。PR のブランチ `fix/security-high-risk` をチェックアウトしてから実行してください。

```powershell
git fetch origin
git switch fix/security-high-risk
cd carrip
npx supabase login
npx supabase link --project-ref qrgtaxatrictwmowsbmz
npx supabase migration list
```

`migration list` の **Remote 欄**を確認します。

- **空欄が新しい 2 本（`20261128120000`・`20261128130000`）だけ**の場合：手順 C へ進む
- **古いもの（`20260606062648`〜`20260801160000`）にも空欄がある**場合：古いものは SQL Editor ですでに適用済みのはずなので、履歴に「適用済み」と記録してから進む。記録しないと、`db push` で古いマイグレーションが再実行されます。下のコマンドには、**Remote 欄が空欄だった古いものだけ**を並べてください（例は全部が空欄だった場合）

  ```powershell
  npx supabase migration repair --status applied 20260606062648 20260710140000 20260710150000 20260801140000 20260801150000 20260801160000
  ```

  > 本番に本当に適用済みかわからないものがある場合は、記録する前にダッシュボードでテーブル・ポリシーがあるか確認してください。

### 手順 C. マイグレーションを適用する

```powershell
npx supabase db push
```

CLI を使わない場合は、Supabase ダッシュボード → SQL Editor で次の 2 ファイルを**この順番で**実行しても構いません。

1. `carrip/supabase/migrations/20261128120000_share_rpc_lockdown.sql`
2. `carrip/supabase/migrations/20261128130000_pois_owned_by_creator.sql`

**適用後の確認（SQL Editor）**

```sql
-- 共有用の anon ポリシーが消えていること（0 行）
select tablename, policyname from pg_policies
where policyname in ('shares_select_public', 'routes_select_shared',
                     'route_stops_select_shared', 'trips_select_shared',
                     'pois_insert_authenticated');

-- 新しい関数があること（1 行）
select proname from pg_proc where proname = 'get_shared_trip';

-- pois に created_by 列があること（1 行）
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'pois' and column_name = 'created_by';
```

**anon key で共有データが読めないことの確認**（`[]` が返れば OK）

```powershell
curl.exe -s "https://qrgtaxatrictwmowsbmz.supabase.co/rest/v1/shares?select=*" -H "apikey: <anon key>"
```

### 手順 D. PR をマージして本番で確認する

1. [PR #764](https://github.com/TeamGarnet2026/carrip/pull/764) の CI（unit・e2e・Vercel）が成功していることを確認してマージする
2. Vercel の本番デプロイが完了したら、本番 URL で次を確認する

- [ ] トップページが表示される
- [ ] 条件入力 → 行き先選択 → ルート一覧まで進み、費用が表示される
- [ ] ルート一覧で Google マップが表示される（OpenStreetMap になる場合は `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` を確認）
- [ ] ログイン → プラン保存 → マイプランに表示される（M-3 の確認）
- [ ] 共有 URL を発行し、**未ログインのブラウザ**で開ける（H-1 の確認）
- [ ] 存在しない共有コード（例：`/share/zzzzzzzz`）で「ページが見つかりません」になる
- [ ] `/login?redirectTo=/%5Cevil.com` でログインすると、外部サイトではなく `/trips` に移動する（M-1 の確認）
- [ ] `GET /api/health/google-maps` が **404** になる（H-3 の確認）
- [ ] `GET /api/health/redis` が `ok: true` かつ `backend: "redis"` を返す
- [ ] Sentry に新しいエラーが急増していない

問題があれば [障害対応フロー](../incident.md) に従って報告してください。

### 手順 E. 古い API キーを無効にする

手順 D の確認がすべて終わったら、Google Cloud Console で**古い `GOOGLE_CLOUD_API_KEY` を削除**します。削除後に本番でルート検索・場所検索が動くことをもう一度確認してください。

### うまくいかなかったとき（ロールバック）

- **アプリだけ戻したい場合：** Vercel で直前のデプロイに戻すと、共有ページが表示できなくなります（古いコードはテーブルを直接読むため）。共有ページ以外は動きます。**H-1 の脆弱性が戻るため、共有用ポリシーを元に戻すことはおすすめしません。** 新しいコードを直して出し直す方向で対応してください
- **POI のマイグレーション（M-3）：** 古いコードのままでも動きます（`created_by` は既定値で自動的に入るため）

---

## 5. 残っている課題（今回は未対応）

| # | 内容 | 推奨する対応 |
|---|---|---|
| L-1 | セキュリティヘッダー（CSP・`X-Frame-Options`・`Referrer-Policy` など）が設定されていない | `next.config.ts` の `headers()` で設定する |
| L-2 | `external_prices` テーブルの RLS がマイグレーションにない（ベースのスキーマファイルが空のため確認できない） | **DB 責任者が** ダッシュボードで RLS が有効か確認する |
| L-3 | Next.js 16 で `middleware.ts` が非推奨（`proxy.ts` に名前変更） | `npx @next/codemod@canary middleware-to-proxy .` で移行する |
| L-4 | `supabase/.temp/` がコミットされている（中身はプロジェクト ref のみで機密ではない） | `.gitignore` に追加し、追跡をやめる |
| L-5 | 依存パッケージの Moderate 5 件（`glob` / `minimatch`） | `npm audit fix` で更新する |
| L-6 | 回数制限は Redis 障害時に制限なしで通す（利用者を止めないための設計） | 必要に応じて、有料 API だけ障害時は拒否する設定を検討する |

---

## 6. 変更ファイル一覧（PR #764）

| 区分 | ファイル |
|---|---|
| DB | `supabase/migrations/20261128120000_share_rpc_lockdown.sql`（新規）、`supabase/migrations/20261128130000_pois_owned_by_creator.sql`（新規）、`supabase/config.toml`、`types/supabase.ts` |
| 共有（H-1） | `lib/share/service.ts`、`app/api/share/[short_code]/route.ts` |
| API キー（H-2） | `next.config.ts`、`lib/google/maps-key.ts`、`components/routes/routes-map.tsx`、`components/routes/routes-google-map.tsx`、`.env.example`、`README.md`、`docs/deploy.md` |
| 回数制限（H-3・M-4） | `lib/api/rate-limit.ts`、`app/api/prices/toll/route.ts`、`app/api/health/google-maps/route.ts`（ルート生成・再計算の制限は #766 のものをそのまま使う） |
| 依存（H-4） | `package.json`、`package-lock.json` |
| リダイレクト（M-1） | `lib/auth/safe-redirect.ts`（新規）、`app/login/page.tsx`、`app/signup/page.tsx`、`utils/supabase/middleware.ts` |
| エラー文言（M-2） | `lib/api/errors.ts`（新規）、`app/api/**/route.ts`、`lib/routes/build.ts`、`lib/routes/recalculate.ts` |
| POI（M-3） | `lib/trips/service.ts` |

**確認済み：** 単体テスト 267 件成功、`tsc --noEmit` エラーなし、`next build` 成功。
**未確認：** マイグレーションを適用した環境での画面の動作（手順 D で確認してください）。
