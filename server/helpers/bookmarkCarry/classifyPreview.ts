import type {
  BookmarkCarryItem,
  BookmarkCarryCounts,
  BookmarkCarryPreviewResponse,
  BookmarkCarryReason
} from './bookmarkCarryTypes';
import {
  hashMatchesFor,
  planByName,
  type CarryBookmark,
  type CarryInput,
  type CarryUnit
} from './planBookmarkCarry';

export interface ClassifyPreviewParams {
  input: CarryInput;
  selfUserId: string;
  /** 旧単位が絵の照合に使えるか（既定は画像ページのハッシュ）。動画は指紋の有無で渡す */
  hasHash?: (old: CarryUnit) => boolean;
  /** 新しい単位に絵で照合できる種類（画像ページ・動画ファイル）があるか。動画以外のファイルは false */
  canMatchByHash: boolean;
}

const zero = (): BookmarkCarryCounts => ({ keep: 0, match: 0, delete: 0 });
const hasAnchor = (b: CarryBookmark) => b.filePath !== null || b.fileName !== null;

function classifyOne(
  b: CarryBookmark,
  matchedByName: boolean,
  hashReason: BookmarkCarryReason | undefined,
  canMatchByHash: boolean
): { outcome: BookmarkCarryItem['outcome']; reason: BookmarkCarryReason } {
  if (matchedByName) return { outcome: 'keep', reason: 'same_name' };
  if (!hasAnchor(b)) return { outcome: 'delete', reason: 'no_anchor' };
  if (!canMatchByHash) return { outcome: 'delete', reason: 'no_counterpart' };
  // hash_unmatched = 旧に絵の手掛かりがあり、名前で取られていない新しい単位もある（= 絵で当たるかもしれない）
  if (hashReason === 'hash_unmatched') return { outcome: 'match', reason: 'hash_candidate' };
  return { outcome: 'delete', reason: hashReason ?? 'no_counterpart' };
}

/**
 * 確定前の予測。名前（kept・同名・1 ファイル同士）で当たるものは keep、名前で当たらず絵で
 * 当たる見込みがあるものは match（hash_candidate）、それ以外は delete。実際の付け替え
 * （finishPlan）と同じ planByName / hashMatchesFor を使い、絵の照合そのものだけを省く。
 * items は自分の分のうち keep 以外（消える → 絵で照合 の順）、counts は自分、others は他のユーザー
 */
export function classifyPreview(params: ClassifyPreviewParams): BookmarkCarryPreviewResponse {
  const { input, selfUserId, hasHash, canMatchByHash } = params;
  const byName = planByName(input);
  const { reasons } = hashMatchesFor(input, byName, new Map(), hasHash);
  const counts = zero();
  const others = zero();
  const deleted: BookmarkCarryItem[] = [];
  const candidates: BookmarkCarryItem[] = [];
  for (const b of input.bookmarks) {
    const { outcome, reason } = classifyOne(
      b,
      byName.matched.has(b.id),
      reasons.get(b.id),
      canMatchByHash
    );
    const mine = b.userId === selfUserId;
    (mine ? counts : others)[outcome]++;
    if (!mine || outcome === 'keep') continue;
    const item: BookmarkCarryItem = {
      contentId: input.contentId,
      bookmarkId: b.id,
      kind: b.kind,
      fileIndex: b.fileIndex,
      positionStart: b.positionStart,
      positionEnd: b.positionEnd,
      comment: b.comment,
      outcome,
      reason
    };
    (outcome === 'delete' ? deleted : candidates).push(item);
  }
  return { items: [...deleted, ...candidates], counts, others };
}
