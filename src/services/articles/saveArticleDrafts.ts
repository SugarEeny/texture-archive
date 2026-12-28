import { api } from '../api';
import { articleFormToMeta, type ArticleFormState } from '../../utils/articleForm';
import type { ArticleMetaUpdate, ArticleVariantInput } from '../api/articleBodyApi';
import {
  draftHeading,
  isDraftDirty,
  type ArticleDraft
} from '../../utils/articleDrafts/articleDraftSummary';
import type { ArticleSaveResult } from '../../utils/articleDrafts/articleDraftsReducer';

export interface ArticleSaveFailure {
  key: string;
  heading: string;
  message: string;
}

export interface SaveArticleDraftsResult {
  /** reducer の `saved` にそのまま渡せる（成功分だけ） */
  results: ArticleSaveResult[];
  failures: ArticleSaveFailure[];
}

function errorMessage(e: unknown): string {
  // ApiError はサーバーの日本語メッセージを message に持つ
  return e instanceof Error && e.message ? e.message : '記事を保存できませんでした';
}

function metaChanged(a: ArticleFormState, b: ArticleFormState): boolean {
  return a.title !== b.title || a.sourceUrl !== b.sourceUrl || a.publishedAt !== b.publishedAt;
}

/** 採録の公開日時は欄が分までなので、欄を変えていなければ元の iso をそのまま使う */
function releaseOf(d: ArticleDraft, form: ArticleFormState) {
  const meta = articleFormToMeta(form);
  const exact = d.exactPublishedAt;
  if (exact && exact.form === form.publishedAt && meta.releaseDate) {
    return { ...meta, releasedAt: exact.iso };
  }
  return meta;
}

/** 更新で送るのは変わった欄だけ（公開日時は日付と時刻を組で） */
function metaUpdate(d: ArticleDraft, form: ArticleFormState, initial: ArticleFormState) {
  const meta = releaseOf(d, form);
  const out: ArticleMetaUpdate = {};
  if (form.title !== initial.title) out.label = meta.label;
  if (form.sourceUrl !== initial.sourceUrl) out.url = meta.url;
  if (form.publishedAt !== initial.publishedAt) {
    out.releaseDate = meta.releaseDate;
    out.releasedAt = meta.releasedAt;
  }
  return out;
}

/** 作成で送るのは入っている値だけ */
function createInput(d: ArticleDraft, form: ArticleFormState): ArticleVariantInput {
  const meta = releaseOf(d, form);
  const input: ArticleVariantInput = { body: form.body };
  if (meta.label !== null) input.label = meta.label;
  if (meta.url !== null) input.url = meta.url;
  if (meta.releaseDate !== null) input.releaseDate = meta.releaseDate;
  if (meta.releasedAt !== null) input.releasedAt = meta.releasedAt;
  if (d.collectedId !== null) input.collectedId = d.collectedId;
  return input;
}

/**
 * 下書きを保存する。**削除 → 更新 → 本体 → 作成**の順に 1 件ずつ直列で送る。
 * 削除を先にするのは、数と順を確定させてから作るため。
 * - 子（target: child）は作品として削除 / 更新（本文とメタを別々に・変わった方だけ）/ 作成
 * - 本体（target: main）は本文だけ（メタは作品自身のものなので送らない）。削除の対象にならない
 * 1 件ごとに try し、失敗しても残りを続ける。例外は投げない
 * （「作品は保存したが記事が失敗」の文言は呼び出し側が持つ）。
 */
export async function saveArticleDrafts(
  contentId: number,
  drafts: readonly ArticleDraft[]
): Promise<SaveArticleDraftsResult> {
  const targets = drafts.filter(isDraftDirty);
  const children = targets.filter((d) => d.target !== 'main');
  const deletes = children.filter((d) => d.articleId !== null && d.removed);
  const updates = children.filter((d) => d.articleId !== null && !d.removed && d.form && d.initial);
  const mains = targets.filter((d) => d.target === 'main' && !d.removed && d.form);
  const creates = children.filter((d) => d.articleId === null && d.form);

  const out: SaveArticleDraftsResult = { results: [], failures: [] };
  const run = async (d: ArticleDraft, job: () => Promise<ArticleSaveResult>) => {
    try {
      out.results.push(await job());
    } catch (e) {
      out.failures.push({ key: d.key, heading: draftHeading(d), message: errorMessage(e) });
    }
  };

  for (const d of deletes) {
    await run(d, async () => {
      await api.deleteArticleVariant(d.articleId as number);
      return { key: d.key, outcome: 'deleted' };
    });
  }
  for (const d of updates) {
    await run(d, async () => {
      const form = d.form!;
      const initial = d.initial!;
      const id = d.articleId as number;
      if (form.body !== initial.body) await api.saveArticleBody(id, form.body);
      if (metaChanged(form, initial)) await api.updateArticleMeta(id, metaUpdate(d, form, initial));
      return { key: d.key, outcome: 'saved', articleId: id, form };
    });
  }
  for (const d of mains) {
    await run(d, async () => {
      const form = d.form!;
      // 本体の下書きは articleId = 作品自身（追加ページでは null で、作ったばかりの作品に書く）
      // 採録由来は initial = 生成時の値なので、本文が同じでも保存する（出所を覚えさせ、参照を書き換えさせる）
      if (d.collectedId !== null || !d.initial || form.body !== d.initial.body) {
        await (d.collectedId === null
          ? api.saveArticleBody(contentId, form.body)
          : api.saveArticleBody(contentId, form.body, d.collectedId));
      }
      return { key: d.key, outcome: 'saved', articleId: contentId, form };
    });
  }
  for (const d of creates) {
    await run(d, async () => {
      const form = d.form!;
      const saved = await api.createArticleVariant(contentId, createInput(d, form));
      return { key: d.key, outcome: 'saved', articleId: saved.id, form };
    });
  }
  return out;
}
