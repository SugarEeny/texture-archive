// 記事本文が参照する採録の束の件数を、種類（画像 / 音声 / 動画 / その他）ごとに数える純関数。
// 束の一覧を渡すと、その束の枚数の範囲内の参照だけを数える（束が無い種類・範囲外は数えない）。
// 同じ参照（種類 + 位置）が本文に何度出ても 1 件。0 件の種類は含めない。

import type { CollectedDialogFileSet } from './collectedTypes';
import {
  COLLECTED_REF_KINDS,
  type CollectedRef,
  type CollectedRefKind
} from '../../../server/helpers/contentArticle/collectedRefs';

export type ArticleRefCounts = Partial<Record<CollectedRefKind, number>>;

export function countArticleRefs(
  refs: readonly CollectedRef[],
  sets?: readonly Pick<CollectedDialogFileSet, 'kind' | 'fileCount'>[]
): ArticleRefCounts {
  const inRange = (r: CollectedRef) => {
    if (!sets) return true;
    const set = sets.find((s) => s.kind === r.kind);
    return set !== undefined && r.position <= set.fileCount;
  };
  const seen = new Set(refs.filter(inRange).map((r) => `${r.kind}:${r.position}`));
  const counts: ArticleRefCounts = {};
  for (const kind of COLLECTED_REF_KINDS) {
    const n = [...seen].filter((key) => key.startsWith(`${kind}:`)).length;
    if (n > 0) counts[kind] = n;
  }
  return counts;
}
