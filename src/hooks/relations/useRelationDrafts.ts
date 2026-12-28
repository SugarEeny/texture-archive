import { useCallback, useMemo, useState } from 'react';
import { newRelationDraft, toRelationDrafts, type RelationDraft } from './relationDrafts';
import { buildRelationChanges } from './relationDraftDiff';
import type { ContentRelationDto, RelationValue } from '../../types/contentRelation';

interface State {
  /** 保存済みの状態。追加画面では空のまま */
  initial: RelationDraft[];
  items: RelationDraft[];
}

const EMPTY: State = { initial: [], items: [] };

/** 追加 / 編集フォームの関連付けの下書き。保存は作品の作成 / 更新にまとめて載せる */
export function useRelationDrafts() {
  const [state, setState] = useState<State>(EMPTY);
  const setItems = useCallback(
    (next: (items: RelationDraft[]) => RelationDraft[]) =>
      setState((prev) => ({ ...prev, items: next(prev.items) })),
    []
  );

  const add = useCallback(
    (value: RelationValue) => {
      const draft = newRelationDraft(value);
      setItems((items) => [...items, draft]);
    },
    [setItems]
  );
  const update = useCallback(
    (key: string, value: RelationValue) =>
      setItems((items) => items.map((d) => (d.key === key ? { ...d, value } : d))),
    [setItems]
  );
  const remove = useCallback(
    (key: string) => setItems((items) => items.filter((d) => d.key !== key)),
    [setItems]
  );
  /** 保存済みの関連付けを初期値にする（編集画面） */
  const init = useCallback((relations: ContentRelationDto[]) => {
    const drafts = toRelationDrafts(relations);
    setState({ initial: drafts, items: drafts });
  }, []);
  /** 持ち越した下書きを戻す（追加画面） */
  const restore = useCallback((items: RelationDraft[]) => setItems(() => items), [setItems]);
  const revert = useCallback(() => setState((prev) => ({ ...prev, items: prev.initial })), []);
  const reset = useCallback(() => setState(EMPTY), []);

  const changes = useMemo(() => buildRelationChanges(state.initial, state.items), [state]);

  return { ...state, changes, add, update, remove, init, restore, revert, reset };
}

export type RelationDraftsApi = ReturnType<typeof useRelationDrafts>;
