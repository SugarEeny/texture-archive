import { EMPTY_ARTICLE_FORM, isArticleFormDirty, type ArticleFormState } from '../articleForm';
import { articleFormHeading, isDraftTouched, type ArticleDraft } from './articleDraftSummary';

export interface ArticleDraftsState {
  drafts: ArticleDraft[];
  activeKey: string | null;
}

export const INITIAL_ARTICLE_DRAFTS: ArticleDraftsState = { drafts: [], activeKey: null };

/** 保存 1 件の結果。saved は保存した時点の form を持つ（保存中に打たれた分は dirty のまま残る） */
export type ArticleSaveResult =
  | { key: string; outcome: 'saved'; articleId: number; form: ArticleFormState }
  | { key: string; outcome: 'deleted' };

export type ArticleDraftsAction =
  /** 空の手書きの下書きを足して選ぶ。key は呼び出し側で採る（reducer を純粋に保つ） */
  | { type: 'add'; key: string; target?: ArticleDraft['target'] }
  /** 編集ページ: 既存記事（家族の記事）の要約から初期化する（form は未読み込み）。target 省略 = child */
  | {
      type: 'initFromSummaries';
      items: { key: string; articleId: number; label: string; target?: ArticleDraft['target'] }[];
    }
  /** 既存記事の本文を GET し終えた。読み込み済みなら無視する */
  | { type: 'loaded'; key: string; form: ArticleFormState }
  | { type: 'edit'; key: string; patch: Partial<ArticleFormState> }
  /** 既存は removed を立てる。新規は配列から除く */
  | { type: 'remove'; key: string }
  | { type: 'undoRemove'; key: string }
  | { type: 'select'; key: string | null }
  /** 採録の下書きの再確定。触っていない同じ origin の下書きを置き換え、触ったものは残す */
  | { type: 'applyCollected'; origin: 'collectedPost'; drafts: ArticleDraft[] }
  | { type: 'saved'; results: ArticleSaveResult[] }
  /** carryover からの復元 */
  | { type: 'restore'; state: ArticleDraftsState };

/** 新しい手書きの下書き */
export function newManualDraft(
  key: string,
  target: ArticleDraft['target'] = 'child'
): ArticleDraft {
  return {
    key,
    target,
    articleId: null,
    origin: 'manual',
    collectedId: null,
    form: EMPTY_ARTICLE_FORM,
    initial: EMPTY_ARTICLE_FORM,
    summary: { label: '' },
    removed: false
  };
}

function mapDraft(
  state: ArticleDraftsState,
  key: string,
  fn: (d: ArticleDraft) => ArticleDraft
): ArticleDraftsState {
  return { ...state, drafts: state.drafts.map((d) => (d.key === key ? fn(d) : d)) };
}

/** 選択中の下書きが無くなったら null へ */
function keepActive(state: ArticleDraftsState): ArticleDraftsState {
  const ok = state.activeKey === null || state.drafts.some((d) => d.key === state.activeKey);
  return ok ? state : { ...state, activeKey: null };
}

export function articleDraftsReducer(
  state: ArticleDraftsState,
  action: ArticleDraftsAction
): ArticleDraftsState {
  switch (action.type) {
    case 'add': {
      const draft = newManualDraft(action.key, action.target);
      if (draft.target === 'main') {
        // 本体は 1 件まで。あればそれを選ぶだけ。無ければ追加順に関わらず先頭へ
        const existing = state.drafts.find((d) => d.target === 'main');
        if (existing) return { ...state, activeKey: existing.key };
        return { drafts: [draft, ...state.drafts], activeKey: action.key };
      }
      return { drafts: [...state.drafts, draft], activeKey: action.key };
    }
    case 'initFromSummaries':
      return {
        drafts: action.items.map((i) => ({
          key: i.key,
          target: i.target ?? 'child',
          articleId: i.articleId,
          origin: 'manual',
          collectedId: null,
          form: null,
          initial: null,
          summary: { label: i.label },
          removed: false
        })),
        activeKey: null
      };
    case 'loaded':
      return mapDraft(state, action.key, (d) =>
        d.form ? d : { ...d, form: action.form, initial: action.form }
      );
    case 'edit':
      return mapDraft(state, action.key, (d) => {
        if (!d.form) return d;
        const form = { ...d.form, ...action.patch };
        return { ...d, form, summary: { label: articleFormHeading(form) } };
      });
    case 'remove': {
      const target = state.drafts.find((d) => d.key === action.key);
      if (!target) return state;
      if (target.target === 'main') {
        // 本体の記事は作品ごと消える。配列から除かず、本文が空に戻るだけ
        return mapDraft(state, action.key, (d) => ({
          ...d,
          form: d.form ? { ...d.form, body: '' } : d.form
        }));
      }
      if (target.articleId === null) {
        return keepActive({ ...state, drafts: state.drafts.filter((d) => d.key !== action.key) });
      }
      return mapDraft(state, action.key, (d) => ({ ...d, removed: true }));
    }
    case 'undoRemove':
      return mapDraft(state, action.key, (d) => ({ ...d, removed: false }));
    case 'select':
      return { ...state, activeKey: action.key };
    case 'applyCollected': {
      // 触った下書きは人の編集なので残す。触っていない同 origin の新規だけ入れ替える
      // 本体の下書きが届くなら、触っていない本体の新規（空の手書きなど）も入れ替える（本体は 1 件まで）
      const incomingMain = action.drafts.some((d) => d.target === 'main');
      const replaceable = (d: ArticleDraft) =>
        d.articleId === null &&
        !isDraftTouched(d) &&
        (d.origin === action.origin || (incomingMain && d.target === 'main'));
      const kept = state.drafts.filter((d) => !replaceable(d));
      // 残した下書きと同じ元から作られたものは足さない（足すと同じ記事が 2 件保存される）。
      // 触った本体が残っているなら、届いた本体は足さない
      const keptMain = kept.some((k) => k.target === 'main');
      const incoming = action.drafts.filter(
        (d) => !kept.some((k) => isSameSource(k, d)) && !(d.target === 'main' && keptMain)
      );
      // 本体の下書きは配列の先頭
      const drafts = [...kept, ...incoming];
      const main = drafts.filter((d) => d.target === 'main');
      return keepActive({
        ...state,
        drafts: [...main, ...drafts.filter((d) => d.target !== 'main')]
      });
    }
    case 'saved':
      return keepActive(applySaved(state, action.results));
    case 'restore':
      return normalizeDraftTargets(action.state);
  }
}

/** target を持たない古い持ち越しの下書きは child として扱う */
export function normalizeDraftTargets(state: ArticleDraftsState): ArticleDraftsState {
  if (state.drafts.every((d) => d.target)) return state;
  return { ...state, drafts: state.drafts.map((d) => (d.target ? d : { ...d, target: 'child' })) };
}

/** 採録の下書きは initial = 生成時の値なので、initial と届いた値が同じなら同じ元から作られた */
function isSameSource(kept: ArticleDraft, incoming: ArticleDraft): boolean {
  return (
    kept.origin === incoming.origin &&
    kept.initial !== null &&
    incoming.form !== null &&
    !isArticleFormDirty(kept.initial, incoming.form)
  );
}

function applySaved(state: ArticleDraftsState, results: ArticleSaveResult[]): ArticleDraftsState {
  const byKey = new Map(results.map((r) => [r.key, r]));
  const drafts: ArticleDraft[] = [];
  for (const d of state.drafts) {
    const r = byKey.get(d.key);
    if (!r) drafts.push(d);
    else if (r.outcome === 'saved') {
      drafts.push({ ...d, articleId: r.articleId, initial: r.form, removed: false });
    }
  }
  return { ...state, drafts };
}
