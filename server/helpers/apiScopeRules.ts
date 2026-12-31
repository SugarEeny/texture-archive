import type { ApiScope } from './apiScopes';
import { CUID, GET, N, WRITE, type ScopeRule } from './apiScopeRules/ruleTypes';
import { INBOX_RULES } from './apiScopeRules/inboxRules';

/**
 * `(method, path) → 必要な API スコープ` の宣言的ルール表。
 *
 * 形は `server/helpers/stats/transferCategory.ts` を踏襲（正規表現配列を上から順に試す
 * 純粋関数）。違うのは**既定値を持たない**こと — 該当ルールが無ければ `null` を返し、
 * `server/middleware/apiScopeGuard.ts` が 403 で落とす（**fail-closed**）。
 * 新しいエンドポイントを足してここに書き忘れると「キーからは使えない」側へ倒れるので、
 * 書き忘れが権限の穴にならない。書き忘れ自体は
 * `server/test/apiScopeCoverage.test.ts` が全ルート走査で検出する。
 *
 * **順序が本質**: `/contents/:id/` の下にはバイナリ実体（files:read）とメタ情報
 * （contents:read）が混在しており prefix では切れない。個別ルートを先に列挙して、
 * 総称ルールへ落ちる前に捕まえる。
 *
 * path は Express の `req.path`（`/api` プレフィックスとクエリを含まない）を渡す。
 */

const RULES: readonly ScopeRule[] = [
  // ── 作品リソースの実体（バイナリ） ───────────────────────────────
  // メタ情報より必ず先に置く
  {
    methods: GET,
    re: new RegExp(`^/contents/${N}/(page/${N}|download)(/|$)`),
    scope: 'files:read'
  },
  {
    methods: GET,
    re: new RegExp(
      `^/contents/${N}/(video/(file|hls|frame|clip/file)|audio/file|document/file)(/|$)`
    ),
    scope: 'files:read'
  },
  // 区間調整モーダルの波形 peaks のバイナリ（全体の生成物 / 窓）。状態を返す JSON（/peaks）は下の contents:read
  {
    methods: GET,
    re: new RegExp(`^/contents/${N}/peaks/(file|window)$`),
    scope: 'files:read'
  },
  // 区間の継ぎ目の試聴音声（本編の音声の断片なので files:read）
  { methods: GET, re: new RegExp(`^/contents/${N}/loop-seam$`), scope: 'files:read' },

  // ── サムネイル・アイコン（軽量画像だけを許す枠） ─────────────────
  { methods: GET, re: new RegExp(`^/media/${N}/thumbnail$`), scope: 'media:read' },
  {
    methods: GET,
    re: new RegExp(`^/media/(creators|publishers|platforms|tags)/${N}/icon$`),
    scope: 'media:read'
  },
  // クリエイターの横長カバーもアイコンと同じ軽量画像なので media:read
  {
    methods: GET,
    re: new RegExp(`^/media/creators/${N}/cover$`),
    scope: 'media:read'
  },
  // サブスクプランの横長バナーもアイコンと同じ軽量画像なので media:read
  {
    methods: GET,
    re: new RegExp(`^/media/subscription-plans/${N}/banner$`),
    scope: 'media:read'
  },

  // ── 作品のメタ情報 ───────────────────────────────────────────────
  { methods: GET, re: /^\/contents$/, scope: 'contents:read' },
  { methods: GET, re: /^\/contents\/count$/, scope: 'contents:read' },
  { methods: GET, re: /^\/contents\/filter-redirects$/, scope: 'contents:read' },
  // 総称の /contents/:id より前に置く（N='\\d+' なので実際には食われないが、
  // パス名を数値にしない前提が崩れたときに黙って 403 になるのを避ける）
  { methods: GET, re: /^\/contents\/play-queue$/, scope: 'contents:read' },
  // タイトルが似た作品からフォーム値を引き継ぐための候補。作品のメタ情報を返すので contents:read
  { methods: GET, re: /^\/carryover-candidates$/, scope: 'contents:read' },
  { methods: GET, re: new RegExp(`^/contents/${N}$`), scope: 'contents:read' },
  {
    methods: GET,
    re: new RegExp(
      `^/contents/${N}/(archive-entries|page-metas|page-attributes|diff-groups|comic-info(/preview)?|completion-lists)$`
    ),
    scope: 'contents:read'
  },
  // 配信そのものではなく「direct か HLS か」を教える JSON
  { methods: GET, re: new RegExp(`^/contents/${N}/video/playback$`), scope: 'contents:read' },
  // A-B 区間クリップの生成状態（ready/pending/failed/unsupported）を教える JSON。
  // 実体（video/clip/file）は上の files:read 側に置いてある
  { methods: GET, re: new RegExp(`^/contents/${N}/video/clip$`), scope: 'contents:read' },
  // 波形 peaks の生成状態（ready/pending/failed/unsupported）を教える JSON。実体は上の files:read 側
  { methods: GET, re: new RegExp(`^/contents/${N}/peaks$`), scope: 'contents:read' },
  // ページ / 時刻の注釈はライブラリ共有のメタデータ（個人状態ではない）。
  // writeGuard がそちらを admin 限定にしているのに合わせ、閲覧は contents:read に置く
  {
    methods: GET,
    re: new RegExp(`^/contents/${N}/(page-annotations|moment-annotations)$`),
    scope: 'contents:read'
  },

  // ── アップロード ─────────────────────────────────────────────────
  // contents:write より先に置く: finalize / abort-upload は /contents/:id 配下だが
  // 「取り込み専用キー」に作品の更新・削除まで渡さずに済ませたいので別スコープにする。
  // TUS は PATCH/HEAD/DELETE を透過するのでメソッドを問わない（'*'）
  { methods: '*', re: /^\/upload(-plain)?(\/|$)/, scope: 'upload:write' },
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/(finalize|abort-upload)$`),
    scope: 'upload:write'
  },

  // ── 作品の書き込み ───────────────────────────────────────────────
  { methods: WRITE, re: /^\/contents$/, scope: 'contents:write' },
  { methods: WRITE, re: /^\/contents\/batch-(delete|permanent|restore)$/, scope: 'contents:write' },
  { methods: WRITE, re: new RegExp(`^/contents/${N}$`), scope: 'contents:write' },
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/(permanent|restore)$`),
    scope: 'contents:write'
  },
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/thumbnail(/from-(page|frame))?$`),
    scope: 'contents:write'
  },
  {
    methods: WRITE,
    re: new RegExp(
      `^/contents/${N}/(page-annotations/${N}|page-attributes/${N}|moment-annotations/${N}/(${N}|file))$`
    ),
    scope: 'contents:write'
  },
  // ComicInfo.xml の書き込み（cbz の実体を書き換える）も作品の編集として contents:write に寄せる
  { methods: WRITE, re: new RegExp(`^/contents/${N}/comic-info$`), scope: 'contents:write' },
  // 差分グループの手動修正（PUT）と作品単位の再計算（POST）。メタ情報の書き換えなので contents:write
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/diff-groups(/recompute)?$`),
    scope: 'contents:write'
  },
  // 記事ファイル（.md を持つ作品）の本文保存と、子の記事の作成、本体とバリアントの入れ替え、作品の種類の付け替え、
  // 編集確定前のブックマークの行方の予測（何も書かないが、編集の一部なので contents:write）
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/(article|variants|promote|kind|bookmark-carry-preview)$`),
    scope: 'contents:write'
  },

  // 作品の関連付けの追加・変更・削除
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/relations(/${N})?$`),
    scope: 'contents:write'
  },
  // 関連付けの URL 入力欄が引く「その URL の作品が登録済みか」
  { methods: GET, re: /^\/relation-url-matches$/, scope: 'contents:read' },

  // ── 金額 ─────────────────────────────────────────────────────────
  // stats:read / contents:read を渡したクライアントに購入額を見せないための別枠。
  // 対応する GET は requireAdmin でも塞がれているが、スコープでも独立させる
  { methods: GET, re: /^\/stats\/money$/, scope: 'money:read' },
  { methods: GET, re: new RegExp(`^/contents/${N}/price-records$`), scope: 'money:read' },
  // サブスク契約は金額そのもの。**マスタ規則より前**に置かないと master:read で読めてしまう
  {
    methods: GET,
    re: new RegExp(`^/subscription-contracts(/${N})?$`),
    scope: 'money:read'
  },
  // 書き込みは他のマスタ編集と同じ枠（money:write は作らない。実行時は requireAdmin 限定）
  {
    methods: WRITE,
    re: new RegExp(`^/subscription-contracts(/${N})?$`),
    scope: 'master:write'
  },
  // 価格の記録は「作品に紐づくデータの編集」なので書き込み側は contents:write に寄せる
  // （money:write を作らない代わり。実行時は requireAdmin でも admin 限定になる）
  { methods: WRITE, re: new RegExp(`^/contents/${N}/price-records$`), scope: 'contents:write' },
  // 金額の訂正（PATCH /contents/:id/price-records/:recordId）も作成と同じ枠。
  // 価格記録の id は cuid なので N ではなく CUID で受ける。
  // **DELETE も同じ枠で意図して受ける**（WRITE に DELETE を含めているのはそのため）。
  // 誤登録・二重計上を直す唯一の口で、contents:write 止まりなら十分（別枠は作らない）
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/price-records/${CUID}$`),
    scope: 'contents:write'
  },

  // ── 個人状態: 進捗・ブックマーク ─────────────────────────────────
  { methods: GET, re: new RegExp(`^/contents/${N}/video/progress$`), scope: 'progress:read' },
  { methods: WRITE, re: new RegExp(`^/contents/${N}/(video/)?progress$`), scope: 'progress:write' },
  {
    methods: WRITE,
    re: new RegExp(`^/contents/${N}/bookmarks(/${N})?$`),
    scope: 'progress:write'
  },

  // ── 個人状態: マイリスト・お気に入り ─────────────────────────────
  { methods: GET, re: /^\/content-lists$/, scope: 'lists:read' },
  { methods: GET, re: /^\/favorites$/, scope: 'lists:read' },
  { methods: WRITE, re: /^\/content-lists(\/.*)?$/, scope: 'lists:write' },

  // プレイリスト（保存された再生キュー）。マイリストと同じ「作品のコレクション」なので
  // lists:* の枠に並べる。書き込みは content-lists と同じく1行でまとめて覆う
  { methods: GET, re: /^\/playlists$/, scope: 'lists:read' },
  { methods: GET, re: new RegExp(`^/playlists/${N}$`), scope: 'lists:read' },
  { methods: WRITE, re: /^\/playlists(\/.*)?$/, scope: 'lists:write' },

  // ブックマークリスト（作品をまたぐブックマークの棚）。一覧・詳細・所属の逆引きは読み、書き込みは1行で覆う
  {
    methods: GET,
    re: new RegExp(`^/bookmark-lists(/${N}|/memberships/${N})?$`),
    scope: 'lists:read'
  },
  { methods: WRITE, re: /^\/bookmark-lists(\/.*)?$/, scope: 'lists:write' },
  {
    methods: WRITE,
    re: new RegExp(`^/favorites/(creators|publishers|series)/${N}$`),
    scope: 'lists:write'
  },

  // ── 統計 ─────────────────────────────────────────────────────────
  // money は上で先に捕まえてある
  { methods: WRITE, re: new RegExp(`^/stats/session(/${N})?$`), scope: 'stats:write' },
  { methods: GET, re: /^\/stats\/[a-z-]+$/, scope: 'stats:read' },

  // ── マスタ ───────────────────────────────────────────────────────
  {
    methods: GET,
    re: /^\/(master-data|search-suggestions|tag-suggestions|people-suggestions|series-suggestions|tags|tag-categories|platforms|subscription-plans|creator-types|role-aliases|term-aliases)$/,
    scope: 'master:read'
  },
  {
    methods: GET,
    re: new RegExp(`^/(creators|publishers|series)(/overview|/${N}/profile)?$`),
    scope: 'master:read'
  },
  // タグ一覧ページの集計・個別ページ・画像候補（作品の中身ではなく件数とサムネ URL だけ）
  {
    methods: GET,
    re: new RegExp(`^/tags/(overview|${N}/(profile|icon-candidates))$`),
    scope: 'master:read'
  },
  // マスタの CSV 往復。**文字クラスに 0-9 を必ず含めること** —
  // apiScopeCoverage.test.ts の samplePath() は `:param` を一律 `1` に置換するので、
  // `[a-z-]+` だと網羅テストが落ちる。
  // **金額を持つ種目（SubscriptionPlan / SubscriptionContract）をレジストリへ足すときは、
  // このワイルドカードより前に専用ルールを置くこと** — 置かないと master:read のキーへ金額が漏れる
  { methods: GET, re: /^\/master-csv\/[A-Za-z0-9-]+$/, scope: 'master:read' },
  // 選んだ行だけの書き出し。ID を本文で渡すための POST で、何も書かない
  { methods: ['POST'], re: /^\/master-csv\/[A-Za-z0-9-]+\/export$/, scope: 'master:read' },
  {
    methods: WRITE,
    re: /^\/master-csv\/[A-Za-z0-9-]+\/(preview|import)$/,
    scope: 'master:write'
  },

  // タグの統合・分割。総称ルールは `/tags/:id`（数値）までしか見ないので、
  // 非数値の固定パスはここで先に捕まえる（`/dashboards/order` と同じ扱い）。
  // 取りこぼすと fail-closed でキー経由が黙って 403 になる
  { methods: WRITE, re: /^\/tags\/remap(\/preview)?$/, scope: 'master:write' },
  // クリエイター・出版社（サークル）・シリーズ・プラットフォームの統合も同じ理由（"merge" は非数値の固定パス）
  {
    methods: WRITE,
    re: /^\/(creators|publishers|series|platforms)\/merge(\/preview)?$/,
    scope: 'master:write'
  },
  // 採録の役割対応表の「選んだ対応を覚える」も非数値の固定パス。`/tags/remap` と同じく
  // 総称ルールより前に置く（N='\\d+' なので実際には飲まれないが、意図を明示してテストで固定する）
  { methods: WRITE, re: /^\/role-aliases\/remember$/, scope: 'master:write' },
  // 採録の用語対応表（作品形式・レーティング）の「覚える」も同じ理由で固定パスを先に置く
  { methods: WRITE, re: /^\/term-aliases\/remember$/, scope: 'master:write' },
  // 役割マスタ（CreatorType）は id が文字列（'author' 等）なので総称の `/${N}` に乗らない。
  // 文字クラスは `creatorTypeGuards.ts` の CREATOR_TYPE_ID_PATTERN（[a-z0-9-]）と揃える —
  // こちらが緩いと「作れるのにキーで引けない」id ができる。**0-9 を必ず含めること**
  // （apiScopeCoverage の samplePath() は `:id` を `1` に置換する。master-csv と同じ罠）
  { methods: WRITE, re: /^\/creator-types(\/[a-z0-9-]+)?$/, scope: 'master:write' },
  // 作品のサムネイルからタグ画像を設定する（総称ルールの `/icon` の 1 段下）
  { methods: WRITE, re: new RegExp(`^/tags/${N}/icon/from-content$`), scope: 'master:write' },
  {
    methods: WRITE,
    re: new RegExp(
      `^/(tags|tag-categories|platforms|subscription-plans|creators|publishers|series|role-aliases|term-aliases)(/${N}(/(icon|archive|banner|cover))?)?$`
    ),
    scope: 'master:write'
  },

  // ── 設定 ─────────────────────────────────────────────────────────
  // ダッシュボードは1件取得・保存・並び替え（/dashboards/order）まで含めて設定扱いにする。
  // 取りこぼすと fail-closed でキー経由が黙って 403 になる
  {
    methods: GET,
    re: new RegExp(`^/(settings/[a-z-]+|dashboards(/${CUID})?)$`),
    scope: 'settings:read'
  },
  {
    methods: WRITE,
    re: new RegExp(`^/(settings/[a-z-]+|dashboards(/(order|${CUID}))?)$`),
    scope: 'settings:write'
  },

  // ── 重複整理 ─────────────────────────────────────────────────────
  // スキャンと却下一覧は作品の閲覧、却下の登録・解除は作品の編集として扱う。
  // 非数値の固定パスなので総称ルールより前に置く。取りこぼすと fail-closed で
  // キー経由が黙って 403 になる
  // fingerprint-status は「未計算が何件あるか」。候補 0 件の理由が
  // 「重複が無い」なのか「まだ計算していない」なのかを分けるための読み取り
  {
    methods: GET,
    re: /^\/duplicates(\/(dismissals|fingerprint-status))?$/,
    scope: 'contents:read'
  },
  {
    methods: WRITE,
    re: new RegExp(`^/duplicates/(dismissals(/${N}/${N})?|(file-source|merge)(/preview)?)$`),
    scope: 'contents:write'
  },
  // 指紋の全件走査は作品の編集ではなくサーバー全体の保守作業。数十分 CPU を
  // 焼く操作を contents:write のキーで撃てるようにしない
  { methods: WRITE, re: /^\/duplicates\/backfill$/, scope: 'admin' },
  // 差分グループの全件走査。サーバー全体の保守作業なので duplicates/backfill と同じく admin
  { methods: '*', re: /^\/diff-groups\/(status|backfill)$/, scope: 'admin' },
  // ComicInfo.xml の一括書き込みも同じ理由で admin。GET（件数取得）も含める
  // （数百件の cbz を実際に書き換える保守作業で、閲覧専用キーが見て得るものも無い）
  { methods: '*', re: /^\/comic-info\/bulk-write$/, scope: 'admin' },

  // ── 採録の受け皿（ブラウザ拡張）: apiScopeRules/inboxRules.ts ──────
  ...INBOX_RULES,

  // ── 管理 ─────────────────────────────────────────────────────────
  // バックグラウンドタスクはサーバー全体の保守作業。GET も admin に寄せる
  // （閲覧専用ユーザーが見て得るものが無く、キー経由で中断もさせない）
  // 控え（バックアップ）の一覧・ダウンロード・復元も同じ。DB を丸ごと持ち出す/差し替える口を
  // API キーの枠に開けない
  // SSE の合図（/events）も管理者のブラウザだけ。キー経由では長い接続を張らせない
  // フォルダからの取り込み（/folder-import）はサーバーの中のファイルを読むので、キーに開けない
  // アップロードタスク（/upload-tasks）はブラウザのアップロード履歴。キー経由で読み書きさせない
  {
    methods: '*',
    re: /^\/(users|export|storage|background-tasks|upload-tasks|backups|events|folder-import)(\/|$)/,
    scope: 'admin'
  },

  // ── サーバー能力 ─────────────────────────────────────────────────
  // 再生可否の判定に使う公開情報。設定として編集する対象ではないので視聴側に含める
  { methods: GET, re: /^\/server-info$/, scope: 'contents:read' }
];

export function requiredScopeFor(method: string, pathname: string): ApiScope | null {
  // 末尾スラッシュは同一視する（writeGuard.ts と同じ正規化）
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  for (const rule of RULES) {
    if (rule.methods !== '*' && !rule.methods.includes(method)) continue;
    if (rule.re.test(path)) return rule.scope;
  }
  return null;
}
