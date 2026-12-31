import { useState } from 'react';
import { api } from '../../../services/api';
import type { TagSplitRequest } from '../../../services/api/inboxTagsApi';
import { logger } from '../../../utils/logger';
import { useParentTags } from '../../useParentTags';
import type { SimilarTag } from '../../../utils/tagInbox/similarTags';

export type TagAction = 'register' | 'alias' | 'split' | 'hide';

interface Params {
  names: readonly string[];
  similar: readonly SimilarTag[];
  /** 分けるときに送る中身。分けられなければ null */
  splitRequest: TagSplitRequest | null;
  /** キャラが登録済みで確かめるだけなので「分ける」から始める */
  startWithSplit: boolean;
  onDecided: (names: readonly string[]) => void;
  onFailed: (message: string) => void;
}

/**
 * 未登録のタグ（複数可）をどうするかの選びかけと、その確定。
 * 初期値は最初の描画のものを使うので、別のタグに切り替えるときは `key` で作り直すこと。
 */
export function useTagDecision({
  names,
  similar,
  splitRequest,
  startWithSplit,
  onDecided,
  onFailed
}: Params) {
  const same = similar.find((tag) => tag.exact) ?? null;
  const [action, setAction] = useState<TagAction>(
    same ? 'alias' : startWithSplit ? 'split' : 'register'
  );
  const [target, setTarget] = useState<{ id: number; name: string } | null>(same);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [adult, setAdult] = useState(false);
  const parentTags = useParentTags();
  const [busy, setBusy] = useState(false);

  const chosen =
    (action !== 'alias' || target !== null) && (action !== 'split' || splitRequest !== null);
  const canSubmit = !busy && names.length > 0 && chosen;

  const submit = async () => {
    if (!canSubmit) return;
    const list = [...names];
    setBusy(true);
    try {
      if (action === 'register') {
        await api.registerInboxTags({
          names: list,
          categoryId,
          adult,
          parentIds: parentTags.parents.map((t) => t.id),
          primaryParentId: parentTags.primaryId
        });
      } else if (action === 'hide') await api.hideInboxTags({ names: list, hidden: true });
      else if (action === 'split') {
        if (splitRequest !== null) await api.splitInboxTags(splitRequest);
      } else if (target !== null) await api.aliasInboxTags({ names: list, tagId: target.id });
      onDecided(names);
    } catch (err) {
      logger.error('inbox/tags', 'Failed to decide tags', err, { action, count: list.length });
      onFailed(err instanceof Error ? err.message : 'タグの処理に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return {
    action,
    setAction,
    target,
    setTarget,
    categoryId,
    setCategoryId,
    adult,
    setAdult,
    parentTags,
    busy,
    canSubmit,
    submit
  };
}
