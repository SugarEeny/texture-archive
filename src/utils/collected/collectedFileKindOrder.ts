// 本体にする作品ファイル（束）の優先順。設定（`uploads.inboxMainKindOrder`）に持ち、取り込み
// ダイアログが本体の既定を選ぶときに使う。設定の値は手で書き換えられうるので、読み手は必ず
// `normalizeKindOrder` を通して重複・未知・欠けに耐える。

import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';

/** 初期値（ユーザー決定）: 画像 > 動画 > 音声 > 本文 > その他 */
export const DEFAULT_MAIN_KIND_ORDER: readonly CollectedFileKind[] = [
  'images',
  'video',
  'audio',
  'text',
  'other'
];

const KNOWN_KINDS = new Set<string>(DEFAULT_MAIN_KIND_ORDER);

function isKnownKind(value: string): value is CollectedFileKind {
  return KNOWN_KINDS.has(value);
}

/** 重複と未知の kind を落とし、欠けた kind を既定の順で後ろに足す。常に新しい配列を返す */
export function normalizeKindOrder(order: readonly string[] | undefined): CollectedFileKind[] {
  const result: CollectedFileKind[] = [];
  for (const kind of [...(order ?? []), ...DEFAULT_MAIN_KIND_ORDER]) {
    if (isKnownKind(kind) && !result.includes(kind)) result.push(kind);
  }
  return result;
}

/** 隣と入れ替える。先頭で上・末尾で下・含まれない kind は同じ並びの新しい配列を返す */
export function moveKind(
  order: readonly CollectedFileKind[],
  kind: CollectedFileKind,
  direction: 'up' | 'down'
): CollectedFileKind[] {
  const result = [...order];
  const from = result.indexOf(kind);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= result.length) return result;
  [result[from], result[to]] = [result[to], result[from]];
  return result;
}
