// 採録の記事本文から、作品に作る記事（kind は送らずサーバーの既定に任せる）の入力を組む。純関数。
//
// sourceUrl は採録の url を常に入れる（紹介文と違い、記事の出所として意味を持つ）。
// publishedAt は payload.releasedAt（世に出た瞬間）があればそれを UTC にしたもの。無ければ
// payload.releaseDate（YYYY-MM-DD）を UTC 0 時にする（作品の releaseDate と同じ暦の日付の置き方）。
// 記事の画面は日付だけを出すので、時刻不明と UTC 0 時を区別する列は持たない。

import type { CollectedItem } from '../../services/api/inboxApi';
import type { ContentArticleInput } from '../../types/contentArticle';
import { toUtcIso } from '../releaseDateTime';

export function buildCollectedArticleInput(
  collected: Pick<CollectedItem, 'id' | 'url' | 'payload'>,
  articleBody: string
): ContentArticleInput {
  const { title, releaseDate, releasedAt } = collected.payload;
  return {
    title: title ?? null,
    body: articleBody,
    sourceUrl: collected.url,
    publishedAt: releasedAt
      ? toUtcIso(releasedAt)
      : releaseDate
        ? `${releaseDate}T00:00:00.000Z`
        : null,
    collectedId: collected.id
  };
}
