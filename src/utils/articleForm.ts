import type { ContentArticleInput } from '../types/ui';

/** 記事の入力欄の値。記事編集ページと、作品の追加 / 編集画面の記事タブが共有する */
export interface ArticleFormState {
  title: string;
  body: string;
  sourceUrl: string;
  /** `<input type='datetime-local'>` の値（'YYYY-MM-DDTHH:mm'）。空文字 = 未設定 */
  publishedAt: string;
}

export const EMPTY_ARTICLE_FORM: ArticleFormState = {
  title: '',
  body: '',
  sourceUrl: '',
  publishedAt: ''
};

/** ISO 8601 → datetime-local の値。ローカル時刻で表示するので getTimezoneOffset で寄せる */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** 記事の作品（Content）のメタ。子の記事の label / url / 公開日時に当たる */
export interface ArticleMetaSource {
  label: string | null;
  url: string | null;
  releaseDate: string | null;
  releasedAt: string | null;
}

/** 公開日時の欄の値。時刻があればローカル、無ければ日付の 0 時（暦の日付は UTC 0 時で持つ） */
function publishedAtInput(releaseDate: string | null, releasedAt: string | null): string {
  const at = toLocalInput(releasedAt);
  if (at) return at;
  return releaseDate ? `${releaseDate.slice(0, 10)}T00:00` : '';
}

/** 本文 + 作品のメタ → 欄の値。本体の記事はメタを持たないので body だけ渡す */
export function articleFormFromMeta(body: string, meta?: ArticleMetaSource): ArticleFormState {
  return {
    title: meta?.label ?? '',
    body,
    sourceUrl: meta?.url ?? '',
    publishedAt: meta ? publishedAtInput(meta.releaseDate, meta.releasedAt) : ''
  };
}

/** 記事の入力（API の形）から欄の値へ。採録から作る下書きの初期値に使う */
export function articleFormFromInput(input: ContentArticleInput): ArticleFormState {
  return {
    title: input.title ?? '',
    body: input.body ?? '',
    sourceUrl: input.sourceUrl ?? '',
    publishedAt: toLocalInput(input.publishedAt ?? null)
  };
}

/** 公開日時の欄 → API の releaseDate / releasedAt。日付は欄の先頭 10 文字（端末の暦） */
export function publishedAtToRelease(publishedAt: string): {
  releaseDate: string | null;
  releasedAt: string | null;
} {
  if (!publishedAt) return { releaseDate: null, releasedAt: null };
  return { releaseDate: publishedAt.slice(0, 10), releasedAt: new Date(publishedAt).toISOString() };
}

/** 欄 → 子の記事の作品のメタ（label / url / 公開日時）。空欄は null */
export function articleFormToMeta(state: ArticleFormState): ArticleMetaSource {
  return {
    label: state.title.trim() ? state.title : null,
    url: state.sourceUrl.trim() ? state.sourceUrl : null,
    ...publishedAtToRelease(state.publishedAt)
  };
}

/**
 * JSON.stringify で比べると本文の全長を毎レンダー 2 回直列化することになる
 * （20 万文字なら 1 打鍵で 40 万文字）。フィールドは 4 つなので素の比較で足りる
 */
export function isArticleFormDirty(a: ArticleFormState, b: ArticleFormState): boolean {
  return (
    a.title !== b.title ||
    a.body !== b.body ||
    a.sourceUrl !== b.sourceUrl ||
    a.publishedAt !== b.publishedAt
  );
}
