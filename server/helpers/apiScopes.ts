/**
 * API キーのスコープ定義。
 *
 * Cookie セッションは今までどおりフル権限で、スコープは **API キー経由のリクエストにのみ**
 * 効く（server/middleware/apiScopeGuard.ts）。実効権限は
 * 「キーの持ち主の role で許されること」∩「キーのスコープ」であり、
 * role 側の関門は既存の writeGuard.ts / requireAdmin がそのまま担当する。
 *
 * 粒度は「リソース × read/write」の中粒度。エンドポイント単位まで割らないのは、
 * 付け忘れの穴を増やさず UI のチェックボックスが人間に読める数に収まる範囲を選んだため。
 */

export const API_SCOPES = [
  'contents:read',
  'contents:write',
  'files:read',
  'media:read',
  'master:read',
  'master:write',
  'progress:read',
  'progress:write',
  'lists:read',
  'lists:write',
  'stats:read',
  'stats:write',
  'money:read',
  'upload:write',
  'settings:read',
  'settings:write',
  // ブラウザ拡張がサイトから集めたメタデータの投函と読み出し。
  // 作品そのものは書き換えないので contents:write とは分ける（拡張に作品の
  // 削除権まで渡さないため）。実体化は別 API で contents:write 側に寄せる。
  // inbox:write は実体ファイル（原寸画像・本文テキスト）の送信（/inbox/uploads 経由の
  // TUS 中継）も兼ねる — upload:write とは別枠のまま、作品側の権限は渡さない
  'inbox:read',
  'inbox:write',
  'admin'
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

const SCOPE_SET: ReadonlySet<string> = new Set(API_SCOPES);

export function isApiScope(value: unknown): value is ApiScope {
  return typeof value === 'string' && SCOPE_SET.has(value);
}

/**
 * DB のカンマ区切り列をスコープ配列へ。**未知の値は捨てる**。
 *
 * 落とさず throw にすると、廃止したスコープを持つ古いキーが一覧にも出せなくなり
 * UI から失効すらできなくなる。読み出しは常に安全側（知らない権限は与えない）に倒す。
 */
export function parseScopes(raw: string | null | undefined): ApiScope[] {
  if (!raw) return [];
  const seen = new Set<ApiScope>();
  for (const part of raw.split(',')) {
    const s = part.trim();
    if (isApiScope(s)) seen.add(s);
  }
  return [...seen];
}

/** DB へ書く形。スコープ名に `,` を含めない前提はテストで固定している */
export function serializeScopes(scopes: readonly ApiScope[]): string {
  return [...new Set(scopes)].join(',');
}

/**
 * role='user' が**行使できない**スコープ。
 *
 * 対になる定義は `server/helpers/writeGuard.ts` の `USER_WRITABLE`（作品・マスタ・
 * アップロードの書き込みは一律 admin 限定）と、`/stats/money`・`/contents/:id/price-records`
 * ・`/users`・`/export`・`/storage` に貼られた `createRequireAdmin()`。
 *
 * **実行時の権威はあくまでそちら**で、ここは「付けても必ず 403 になるスコープを
 * UI に並べない / 発行時に拒む」ための親切な事前フィルタ。二重管理にはしない
 * （ここを緩めても writeGuard を通らない限り書き込みは通らない）。
 */
const USER_UNGRANTABLE: ReadonlySet<ApiScope> = new Set([
  'contents:write',
  'master:write',
  'upload:write',
  'money:read',
  // 採録（投函・閲覧）はどちらも admin 限定。採録を作品として実体化する操作が
  // Content への書き込み＝admin 限定なので、その手前も全部そこへ揃えてある。
  // 投函だけを user に開くと、閲覧も実体化もできない相手が書き込みだけできる状態になり、
  // しかも件数・容量の上限がどこにも無い。実行時の関門は writeGuard（POST）と
  // ルータの createRequireAdmin（GET）で、ここはそれを UI と発行時に映しているだけ
  'inbox:read',
  'inbox:write',
  'admin'
]);

/** その role のユーザーが自分のキーに付けられるスコープ。未知の role には何も許さない */
export function grantableScopesFor(role: string): ApiScope[] {
  if (role === 'admin') return [...API_SCOPES];
  if (role === 'user') return API_SCOPES.filter((s) => !USER_UNGRANTABLE.has(s));
  return [];
}
