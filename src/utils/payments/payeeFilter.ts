// 決済の取り込み画面（§16）の左ペイン（支払先の一覧）の、キー・絞り込み・集計・行の表示を作る純関数。
// 型はサーバーの境界中立なモジュールから `import type` する。

import type { PayeeListItem } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import type { InboxDetailViewOptions } from '../../hooks/inbox/useInboxDetailView';
import { includesMatch } from '../kanaMatch';

/** 支払先のキー。`<platformId>:<payeeExternalId>`（externalId はサイトの値そのまま） */
function payeeKeyOf(item: Pick<PayeeListItem, 'platformId' | 'payeeExternalId'>): string {
  return `${item.platformId}:${item.payeeExternalId}`;
}

/**
 * `?payee=` の値 → キー。値は `<platformId>:<encodeURIComponent(externalId)>`（`/`・空白・日本語・`:` を
 * 含んでも 1 つの値に収まる）。形が違う・壊れたエンコードは null（無いものとして扱う）
 */
function parsePayeeParam(raw: string | null): string | null {
  const m = raw === null ? null : /^(\d+):(.+)$/.exec(raw);
  if (!m) return null;
  try {
    return `${m[1]}:${decodeURIComponent(m[2])}`;
  } catch {
    return null;
  }
}

/** キー → `?payee=` の値（`parsePayeeParam` の逆） */
function serializePayeeKey(key: string): string {
  const i = key.indexOf(':');
  return `${key.slice(0, i)}:${encodeURIComponent(key.slice(i + 1))}`;
}

/**
 * `useInboxDetailView` にそのまま渡す設定。**参照を安定させる**ためモジュールのトップレベルに 1 つだけ置く
 * （keyOf が毎回変わると行のキーを作り直し続ける）。
 */
export const PAYEE_DETAIL_OPTIONS: InboxDetailViewOptions<PayeeListItem, string> = {
  param: 'payee',
  parse: parsePayeeParam,
  keyOf: payeeKeyOf,
  serialize: serializePayeeKey
};

export interface PlatformOption {
  id: number;
  name: string;
}

/** プラットフォームの絞り込みの選択肢。支払先から重複なしで、名前順 */
export function platformOptions(
  items: readonly Pick<PayeeListItem, 'platformId' | 'platform'>[]
): PlatformOption[] {
  const byId = new Map<number, string>();
  for (const i of items) byId.set(i.platformId, i.platform);
  return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * 名前の検索の当たり判定。前後の空白は無視し、空（空白だけ）なら全件当たり。
 * ひらがな / カタカナ・全角半角などは `includesMatch` が区別しない
 */
export function matchesNameQuery(name: string, q: string): boolean {
  const trimmed = q.trim();
  return trimmed === '' || includesMatch(name, trimmed);
}

/**
 * 行のタグ。覚えた対応 / 名前で一致 / 未対応。
 * 候補が 2 件以上でまだ選んでいない支払先は、一覧の応答（creator も match も null）からは
 * 「候補なし」と区別できないので「未対応」になる（選ぶのは右ペイン）
 */
export function payeeRowTag(item: Pick<PayeeListItem, 'match'>): string {
  if (item.match === 'remembered') return '覚えた対応';
  if (item.match === 'name') return '名前で一致';
  return '未対応';
}
