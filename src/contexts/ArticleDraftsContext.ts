import { createContext, useContext, type RefObject } from 'react';
import type { ArticleFormState } from '../utils/articleForm';
import {
  draftHeading,
  isDraftDirty,
  type ArticleDraft
} from '../utils/articleDrafts/articleDraftSummary';
import type {
  ArticleDraftsState,
  ArticleSaveResult
} from '../utils/articleDrafts/articleDraftsReducer';

/** 一覧・チップ用の要約。**form は持たない**（打鍵のたびに変わるため） */
export interface ArticleDraftItem {
  key: string;
  articleId: number | null;
  /** 本体の `.md`（タブ行には出さない）か、子の記事か */
  target: ArticleDraft['target'];
  origin: ArticleDraft['origin'];
  heading: string;
  /** タブ名用。タイトルそのもの（空ならタブ側で variantN）。打鍵で変わる */
  label: string;
  dirty: boolean;
  removed: boolean;
  /** 本文を読み込み済みか（新規は常に true） */
  loaded: boolean;
}

export interface ArticleDraftsActions {
  /** 空の手書きの下書きを足して選ぶ。足した下書きの key を返す */
  add: (target?: ArticleDraft['target']) => string;
  select: (key: string | null) => void;
  edit: (key: string, patch: Partial<ArticleFormState>) => void;
  remove: (key: string) => void;
  undoRemove: (key: string) => void;
  loaded: (key: string, form: ArticleFormState) => void;
  applyCollected: (origin: 'collectedPost', drafts: ArticleDraft[]) => void;
  applySaved: (results: ArticleSaveResult[]) => void;
  restore: (state: ArticleDraftsState) => void;
  /**
   * ピッカーが作った Markdown 断片を、選択中の下書きの本文のキャレット位置へ入れる。
   * 高頻度側（editor）でなくここに置くのは、挿入元のパネルが打鍵で再レンダーしないため
   */
  insertSnippet: (snippet: string) => void;
  /** 最新の下書き（非同期の保存が打鍵直後の値を読むため。render 中には呼ばない） */
  getDrafts: () => ArticleDraft[];
}

/** 一覧（低頻度）。見出し・dirty・開閉が変わらない打鍵では参照が変わらない */
export interface ArticleDraftsListValue {
  items: readonly ArticleDraftItem[];
  activeKey: string | null;
  count: number;
  actions: ArticleDraftsActions;
}

/** 編集中の 1 件（高頻度）。読むのはエディタだけ */
export interface ArticleDraftEditorValue {
  draftKey: string | null;
  /** 未読み込み・選択なしは null */
  form: ArticleFormState | null;
  setField: <K extends keyof ArticleFormState>(key: K, value: ArticleFormState[K]) => void;
  bodyRef: RefObject<HTMLTextAreaElement | null>;
}

export const ArticleDraftsListContext = createContext<ArticleDraftsListValue | null>(null);
export const ArticleDraftEditorContext = createContext<ArticleDraftEditorValue | null>(null);

export function useArticleDraftsList(): ArticleDraftsListValue {
  const v = useContext(ArticleDraftsListContext);
  if (!v) throw new Error('ArticleDraftsProvider の外では使えません');
  return v;
}

export function useArticleDraftEditor(): ArticleDraftEditorValue {
  const v = useContext(ArticleDraftEditorContext);
  if (!v) throw new Error('ArticleDraftsProvider の外では使えません');
  return v;
}

function toItem(d: ArticleDraft): ArticleDraftItem {
  return {
    key: d.key,
    articleId: d.articleId,
    target: d.target,
    origin: d.origin,
    heading: draftHeading(d),
    label: d.form?.title ?? d.summary.label,
    dirty: isDraftDirty(d),
    removed: d.removed,
    loaded: d.articleId === null || d.form !== null
  };
}

function sameItem(a: ArticleDraftItem, b: ArticleDraftItem): boolean {
  return (
    a.key === b.key &&
    a.articleId === b.articleId &&
    a.target === b.target &&
    a.origin === b.origin &&
    a.heading === b.heading &&
    a.label === b.label &&
    a.dirty === b.dirty &&
    a.removed === b.removed &&
    a.loaded === b.loaded
  );
}

/** 要約を作り直す。1 件ごと・全体とも、同じ中身なら前の参照を返す（一覧の消費者を起こさない） */
export function deriveItems(
  drafts: readonly ArticleDraft[],
  prev: readonly ArticleDraftItem[]
): readonly ArticleDraftItem[] {
  const prevByKey = new Map(prev.map((p) => [p.key, p]));
  const next = drafts.map((d) => {
    const item = toItem(d);
    const old = prevByKey.get(d.key);
    return old && sameItem(old, item) ? old : item;
  });
  const same = next.length === prev.length && next.every((n, i) => n === prev[i]);
  return same ? prev : next;
}
