import { isDraftDirty, type ArticleDraft } from './articleDraftSummary';
import { normalizeDraftTargets, type ArticleDraftsState } from './articleDraftsReducer';

/**
 * ページ間の持ち越しに載せる下書き。**手書き（manual）の新規で、保存で何かが起きる（dirty）ものだけ**。
 * 採録由来は別のページへ持ち越さない（承認済み: 作品ファイルの束と同じ扱い）。空の新規も運ばない。
 * 選択は持ち越さず（activeKey = null）、記事タブを開いたとき先頭が選ばれる。無ければ undefined
 */
export function pickCarryoverDrafts(
  drafts: readonly ArticleDraft[]
): ArticleDraftsState | undefined {
  const picked = drafts.filter(
    (d) => d.origin === 'manual' && d.articleId === null && !d.removed && isDraftDirty(d)
  );
  return picked.length > 0 ? normalizeDraftTargets({ drafts: picked, activeKey: null }) : undefined;
}
