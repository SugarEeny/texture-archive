// 採録の取り込み（記事本文）から、保存前の記事の下書きを組む。純関数。
// 説明文は記事にしない: 基本情報の「紹介文」欄（Content.description）へ入る（applyMetadataPatchToForm）。
//
// 以前は保存後の副作用（runCollectedSideEffects）が記事を作っていた。下書きにすると、人が
// 作品の追加 / 編集画面でプレビューを見て編集でき、保存で一緒に作られる。
// - 投稿の記事本文: 出所（URL・題名・公開日）は buildCollectedArticleInput が採録から引く。collectedId を付ける
//   （サーバーが本文の ta:images/n を取り込み先の参照へ書き換える）
// 人が触らなくても保存で作られる: initial は form と同じ値にして「触っていない」を表し、
// 再確定で置き換えられるようにする（isDraftDirty は採録由来の新規を常に保存対象にする）。

import type { CollectedItem } from '../../services/api/inboxApi';
import { articleFormFromInput, type ArticleFormState } from '../articleForm';
import { articleFormHeading, type ArticleDraft } from '../articleDrafts/articleDraftSummary';
import { buildCollectedArticleInput } from './buildCollectedArticleInput';

function draftOf(
  key: string,
  target: ArticleDraft['target'],
  origin: ArticleDraft['origin'],
  collectedId: number | null,
  form: ArticleFormState
): ArticleDraft {
  return {
    key,
    target,
    articleId: null,
    origin,
    collectedId,
    form,
    initial: form,
    summary: { label: articleFormHeading(form) },
    removed: false
  };
}

export function buildCollectedArticleDrafts({
  collected,
  articleBody,
  newKey,
  asMain = false
}: {
  collected: Pick<CollectedItem, 'id' | 'url' | 'payload'>;
  articleBody?: string;
  /** 下書きの key（reducer を純粋に保つため呼び出し側が採る） */
  newKey: () => string;
  /**
   * 作品形式が「記事」になる採録は、作品そのものが記事なので本文は本体の下書き（target: main）へ入れる。
   * それ以外は従来どおり子の記事の下書き
   */
  asMain?: boolean;
}): ArticleDraft[] {
  const drafts: ArticleDraft[] = [];
  if (articleBody) {
    const input = buildCollectedArticleInput(collected, articleBody);
    const form = articleFormFromInput(input);
    const draft = draftOf(newKey(), asMain ? 'main' : 'child', 'collectedPost', collected.id, form);
    drafts.push(
      input.publishedAt
        ? { ...draft, exactPublishedAt: { form: form.publishedAt, iso: input.publishedAt } }
        : draft
    );
  }
  return drafts;
}
