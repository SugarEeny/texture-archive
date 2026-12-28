import { ARTICLE_BODY_MAX } from '../../../server/helpers/contentArticle/articleLimits';
import { listPendingRefs } from '../../../server/helpers/contentArticle/pendingRefs';
import { normalizeLinkUrl } from '../../../server/helpers/urlDomain';
import { isArticleFormDirty, type ArticleFormState } from '../articleForm';

/** 作品の追加 / 編集画面で編集中の記事 1 件 */
export interface ArticleDraft {
  key: string;
  /**
   * `main` は本体の `.md`、`child` は子の記事の作品。既存の子は `articleId` が子の作品 ID。
   * 本体の下書きは 1 件までで、配列の先頭に置く
   */
  target: 'main' | 'child';
  /** null = 新規（まだ保存していない） */
  articleId: number | null;
  origin: 'manual' | 'collectedPost';
  collectedId: number | null;
  /** 未読み込みの既存記事は null */
  form: ArticleFormState | null;
  /** 保存済み（または生成直後）の値。dirty の基準 */
  initial: ArticleFormState | null;
  /** チップ・一覧用。未読み込みの既存記事の見出しもここから出す */
  summary: { label: string };
  /** 既存記事の削除の予約。新規は配列から除くので立たない */
  removed: boolean;
  /**
   * 採録の公開日時の元の値。欄は分までしか持てないので、人が欄を変えていなければ iso をそのまま送る
   * （form = 生成時の欄の値。公開日時は記事の並び順にも使うので、秒を落とさない）
   */
  exactPublishedAt?: { form: string; iso: string };
}

const HEADING_LENGTH = 40;
const UNTITLED = '無題の記事';

/** 先頭だけ読む（20 万文字を毎打鍵で処理しない） */
const HEAD_SCAN = 400;

function bodyHeading(body: string): string {
  const plain = body
    .slice(0, HEAD_SCAN)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/ta:\S+/g, '')
    .replace(/^[#>\-+*\s]+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > HEAD_SCAN / 10 ? plain.slice(0, HEADING_LENGTH) + '…' : plain;
}

/** 見出し。title があればそれ、無ければ本文の先頭（Markdown の記号と ta: 参照は落とす） */
export function articleFormHeading(form: ArticleFormState): string {
  return form.title.trim() || bodyHeading(form.body) || UNTITLED;
}

export function draftHeading(draft: ArticleDraft): string {
  return (draft.form ? articleFormHeading(draft.form) : draft.summary.label) || UNTITLED;
}

/** 新規でタイトルも本文も空。保存せず黙って捨てる */
export function isDraftEmpty(draft: ArticleDraft): boolean {
  return (
    draft.articleId === null &&
    draft.form !== null &&
    !draft.form.title.trim() &&
    !draft.form.body.trim()
  );
}

/** 人が欄を触ったか（生成直後 / 保存直後の値と違うか）。未読み込みは触れない */
export function isDraftTouched(draft: ArticleDraft): boolean {
  if (!draft.form || !draft.initial) return false;
  return isArticleFormDirty(draft.form, draft.initial);
}

/** 保存で何かが起きるか。採録由来の新規は、触っていなくても作られるので true */
export function isDraftDirty(draft: ArticleDraft): boolean {
  if (draft.articleId !== null) return draft.removed || isDraftTouched(draft);
  if (isDraftEmpty(draft)) return false;
  return draft.origin !== 'manual' || isDraftTouched(draft);
}

export function hasAnyDraftChanges(drafts: readonly ArticleDraft[]): boolean {
  return drafts.some(isDraftDirty);
}

export interface DraftChangeSummary {
  added: string[];
  updated: string[];
  removed: string[];
  /** 本体の記事の本文を保存するか（target: main）。記事の追加 / 更新には数えない */
  mainBody: boolean;
}

/** 確認モーダル用。見出しだけを持ち、本文は含めない（見出しは先頭 40 文字まで） */
export function summarizeDraftChanges(drafts: readonly ArticleDraft[]): DraftChangeSummary {
  const out: DraftChangeSummary = { added: [], updated: [], removed: [], mainBody: false };
  for (const d of drafts) {
    if (!isDraftDirty(d)) continue;
    if (d.target === 'main') {
      out.mainBody = true;
      continue;
    }
    const heading = draftHeading(d);
    if (d.articleId === null) out.added.push(heading);
    else if (d.removed) out.removed.push(heading);
    else out.updated.push(heading);
  }
  return out;
}

export interface DraftIssue {
  key: string;
  heading: string;
  message: string;
}

/** サーバーの articleBodySchema と同じ意味の検証。保存の対象になる下書きだけを見る */
export function validateDrafts(drafts: readonly ArticleDraft[]): DraftIssue[] {
  const issues: DraftIssue[] = [];
  for (const d of drafts) {
    if (!d.form || d.removed || !isDraftDirty(d)) continue;
    const message = validateForm(d.form);
    if (message) issues.push({ key: d.key, heading: draftHeading(d), message });
  }
  return issues;
}

function validateForm(form: ArticleFormState): string | null {
  if (!form.body.trim()) return '本文を入力してください';
  if (form.body.length > ARTICLE_BODY_MAX) {
    return `本文は${ARTICLE_BODY_MAX.toLocaleString('en-US')}文字以内で入力してください`;
  }
  const url = form.sourceUrl.trim();
  if (url && normalizeLinkUrl(url) === null) return '出典 URL は http(s) の URL で入力してください';
  return null;
}

/** 本文の未確定の参照（ta:pending/…）の件数 */
export function countPendingRefs(body: string): number {
  return listPendingRefs(body).length;
}
