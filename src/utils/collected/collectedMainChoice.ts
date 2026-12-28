// 本体にする束の選び方（既定の pickMain と、人の上書きを当てる resolveMain）。
// collectedFilesChoice.ts から切り出した純関数。

import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { collectedFileKindMatchesContentType } from './collectedFileKinds';
import type { DerivedFilesChoice, FilesChoiceRow } from './collectedFilesChoice';
import type { FilesChoiceOverrides } from './collectedTypes';

/** 本体の既定: 作品形式に合う kind の束 → 無ければ優先順。候補から選ぶ（手元のファイルがあれば本体なし） */
export function pickMain(
  candidates: { setId: number; kind: CollectedFileKind }[],
  contentTypeId: string,
  kindOrder: readonly CollectedFileKind[],
  mainHasLocalFiles: boolean
): { setId: number | null; mismatch: boolean } {
  if (mainHasLocalFiles || candidates.length === 0) return { setId: null, mismatch: false };
  const rank = (c: { kind: CollectedFileKind }) => kindOrder.indexOf(c.kind);
  const byOrder = [...candidates].sort((a, b) => rank(a) - rank(b));
  const matching = contentTypeId
    ? byOrder.find((c) => collectedFileKindMatchesContentType(c.kind, contentTypeId))
    : undefined;
  if (matching) return { setId: matching.setId, mismatch: false };
  return { setId: byOrder[0].setId, mismatch: contentTypeId !== '' };
}

export function resolveMain(
  derived: DerivedFilesChoice,
  overrides: FilesChoiceOverrides,
  checkedOf: (row: FilesChoiceRow) => boolean
): { setId: number | null; mismatch: boolean } {
  const eligible = derived.rows.filter((r) => r.canBeMain && checkedOf(r));
  if (overrides.main === 'none') return { setId: null, mismatch: false };
  if (typeof overrides.main === 'number' && eligible.some((r) => r.setId === overrides.main)) {
    // 作品形式が「記事」のまま束を本体に選ぶと種類が合わない（警告）
    return { setId: overrides.main, mismatch: derived.effectiveContentTypeId === 'article' };
  }
  // 手元のファイルがあるときの既定は本体なし（人が束を本体に選んだときだけ置き換わる）
  return pickMain(
    eligible,
    derived.effectiveContentTypeId,
    derived.kindOrder,
    derived.mainHasLocalFiles
  );
}

/** 記事本文が本体になるか。上書き 'article' か、既定（作品形式が記事 + 選べる）。選べないときは false */
export function resolveMainIsArticle(
  derived: DerivedFilesChoice,
  overrides: FilesChoiceOverrides
): boolean {
  if (!derived.article.selectable) return false;
  if (overrides.main === 'article') return true;
  return overrides.main === null && derived.article.defaultMain;
}
