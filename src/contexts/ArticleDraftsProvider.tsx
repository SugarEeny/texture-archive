import { useCallback, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { ArticleFormState } from '../utils/articleForm';
import { insertAtCursor } from '../utils/markdown/insertAtCursor';
import {
  articleDraftsReducer,
  normalizeDraftTargets,
  INITIAL_ARTICLE_DRAFTS,
  type ArticleDraftsAction,
  type ArticleDraftsState
} from '../utils/articleDrafts/articleDraftsReducer';
import {
  ArticleDraftEditorContext,
  ArticleDraftsListContext,
  deriveItems,
  type ArticleDraftItem,
  type ArticleDraftsActions,
  type ArticleDraftEditorValue
} from './ArticleDraftsContext';

interface ProviderState extends ArticleDraftsState {
  items: readonly ArticleDraftItem[];
}

/** reducer は純粋のまま、要約（items）を同じ遷移の中で前の参照を再利用して作る */
function reducer(state: ProviderState, action: ArticleDraftsAction): ProviderState {
  const next = articleDraftsReducer(state, action);
  return { ...next, items: deriveItems(next.drafts, state.items) };
}

export interface ExistingArticleSummary {
  /** 子の記事は子の作品 ID、本体の記事は作品自身の ID */
  articleId: number;
  label: string;
  /** 省略 = child */
  target?: 'main' | 'child';
}

function init(props: {
  initialSummaries?: ExistingArticleSummary[];
  restored?: ArticleDraftsState;
}): ProviderState {
  let base = props.restored ?? INITIAL_ARTICLE_DRAFTS;
  if (!props.restored && props.initialSummaries) {
    base = articleDraftsReducer(base, {
      type: 'initFromSummaries',
      items: props.initialSummaries.map((s) => ({ ...s, key: `existing-${s.articleId}` }))
    });
  }
  base = normalizeDraftTargets(base);
  return { ...base, items: deriveItems(base.drafts, []) };
}

/**
 * 記事の下書きの Provider。children を受けるだけで、打鍵では children を再レンダーしない
 * （value が変わるのは Context の消費者だけ）。
 */
export function ArticleDraftsProvider({
  children,
  initialSummaries,
  restored
}: {
  children: ReactNode;
  initialSummaries?: ExistingArticleSummary[];
  restored?: ArticleDraftsState;
}) {
  const [state, dispatch] = useReducer(reducer, { initialSummaries, restored }, init);
  const stateRef = useRef(state);
  const seqRef = useRef(0);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  // 非同期の保存が打鍵直後の最新を読めるように同期する
  useEffect(() => {
    stateRef.current = state;
  });

  const actions = useMemo<ArticleDraftsActions>(
    () => ({
      add: (target) => {
        const main = target === 'main' && stateRef.current.drafts.find((d) => d.target === 'main');
        if (main) {
          dispatch({ type: 'select', key: main.key });
          return main.key;
        }
        // 持ち越された下書きは前のページの番号を持つので、使われている key を避ける
        const taken = new Set(stateRef.current.drafts.map((d) => d.key));
        let key: string;
        do {
          seqRef.current += 1;
          key = `draft-${seqRef.current}`;
        } while (taken.has(key));
        dispatch({ type: 'add', key, target });
        return key;
      },
      select: (key) => dispatch({ type: 'select', key }),
      edit: (key, patch) => dispatch({ type: 'edit', key, patch }),
      remove: (key) => dispatch({ type: 'remove', key }),
      undoRemove: (key) => dispatch({ type: 'undoRemove', key }),
      loaded: (key, form) => dispatch({ type: 'loaded', key, form }),
      applyCollected: (origin, drafts) => dispatch({ type: 'applyCollected', origin, drafts }),
      applySaved: (results) => dispatch({ type: 'saved', results }),
      restore: (next) => dispatch({ type: 'restore', state: next }),
      insertSnippet: (snippet) => {
        const { activeKey: key, drafts } = stateRef.current;
        const body = drafts.find((d) => d.key === key)?.form?.body;
        if (!key || body === undefined) return;
        const el = bodyRef.current;
        const result = insertAtCursor(
          body,
          el?.selectionStart ?? body.length,
          el?.selectionEnd ?? body.length,
          snippet
        );
        dispatch({ type: 'edit', key, patch: { body: result.value } });
        // React が値を書き戻した後にキャレットを合わせる（同期で設定すると上書きされる）
        queueMicrotask(() => {
          el?.focus();
          el?.setSelectionRange(result.caret, result.caret);
        });
      },
      getDrafts: () => stateRef.current.drafts
    }),
    []
  );

  const listValue = useMemo(
    () => ({ items: state.items, activeKey: state.activeKey, count: state.items.length, actions }),
    [state.items, state.activeKey, actions]
  );

  const activeKey = state.activeKey;
  const activeForm = state.drafts.find((d) => d.key === activeKey)?.form ?? null;

  const setField = useCallback(
    <K extends keyof ArticleFormState>(field: K, value: ArticleFormState[K]) => {
      if (activeKey) dispatch({ type: 'edit', key: activeKey, patch: { [field]: value } });
    },
    [activeKey]
  );

  const editorValue = useMemo<ArticleDraftEditorValue>(
    () => ({ draftKey: activeKey, form: activeForm, setField, bodyRef }),
    [activeKey, activeForm, setField]
  );

  return (
    <ArticleDraftsListContext.Provider value={listValue}>
      <ArticleDraftEditorContext.Provider value={editorValue}>
        {children}
      </ArticleDraftEditorContext.Provider>
    </ArticleDraftsListContext.Provider>
  );
}
