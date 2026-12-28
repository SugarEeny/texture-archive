import { listCollectedRefs } from '../../../server/helpers/contentArticle/collectedRefs';
import type { FileSlot } from '../fileUtils';
import type { ArticleDraft } from './articleDraftSummary';

/**
 * 手書きの下書きが採録の参照（`ta:images/n` など）を含むとき、保存で `collectedId` を付ける
 * （サーバーが本文の参照を、取り込み先のページへ書き換えるのに要る）。
 * 保存時に本文から判定するので、挿入したあとで本文から消した下書きには付かない。
 *
 * 採録の id は、本文が指す種類（kind）の束を載せているスロットの `collectedId`。
 * 複数の種類を指して id が分かれる場合は、最初に出てくる参照のものにする（記事に付けられる採録は 1 つ。
 * 追加ページは採録の候補が 1 つなので、実際には分かれない）。すでに collectedId がある下書きや
 * 手書きでない下書きは変えない
 */
export function withCollectedIds(
  drafts: readonly ArticleDraft[],
  fileSlots: readonly FileSlot[]
): ArticleDraft[] {
  const idByKind = new Map<string, number>();
  for (const slot of fileSlots) {
    if (slot.collectedFiles)
      idByKind.set(slot.collectedFiles.kind, slot.collectedFiles.collectedId);
  }
  if (idByKind.size === 0) return [...drafts];
  return drafts.map((d) => {
    if (d.origin !== 'manual' || d.collectedId !== null || !d.form) return d;
    for (const ref of listCollectedRefs(d.form.body)) {
      const id = idByKind.get(ref.kind);
      if (id !== undefined) return { ...d, collectedId: id };
    }
    return d;
  });
}
