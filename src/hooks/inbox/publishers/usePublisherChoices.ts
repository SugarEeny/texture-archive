import { useCallback, useState } from 'react';
import { api } from '../../../services/api';
import { ApiError } from '../../../services/apiFetch';
import type { PublisherInboxItem } from '../../../services/api/inboxPublishersApi';
import type { PublisherWithUsage } from '../../../services/api/types';
import type { PublisherSelection } from '../../../utils/publishers/publisherInboxView';
import { logger } from '../../../utils/logger';

/**
 * 既定の選択（remembered ?? candidate）。item（取り直すたびに別オブジェクト）をキーに覚え、同じ item には
 * 同じ参照を返す。毎回新しいオブジェクトを返すと、行の `React.memo` が選択の変化と見分けられず効かない。
 */
const defaultSelections = new WeakMap<PublisherInboxItem, PublisherSelection | null>();

function defaultSelectionOf(item: PublisherInboxItem): PublisherSelection | null {
  if (defaultSelections.has(item)) return defaultSelections.get(item) ?? null;
  const base = item.remembered ?? item.candidate;
  const selection = base ? { id: base.id, name: base.name, created: false } : null;
  defaultSelections.set(item, selection);
  return selection;
}

interface Params {
  /** 作ったものを選択肢へ足す（`usePublisherOptions().add`） */
  add: (p: PublisherWithUsage) => void;
  /** 一覧の取り直し（同名の 409 で、母集団が古いと分かったとき） */
  reload: () => void;
}

/**
 * 行ごとの対応先の選択。
 * - 人が選ぶまでは既定（覚えた対応 → 候補）。選択は `profileId` の鍵で持ち、effect で戻さない。
 * - `choose(item, null)` は選択を外す（既定へは戻らない）。
 * - 名前で作ると `created: true` で選んだ状態にする。同名があって 409 のときは行にエラーを出し、
 *   一覧を取り直す（候補に出ているはずなので）。
 */
export function usePublisherChoices({ add, reload }: Params) {
  const [chosen, setChosen] = useState<Record<number, PublisherSelection | null>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());

  const selectionOf = useCallback(
    (item: PublisherInboxItem): PublisherSelection | null => {
      if (item.profileId in chosen) return chosen[item.profileId];
      return defaultSelectionOf(item);
    },
    [chosen]
  );

  const clearError = (profileId: number) =>
    setErrors((prev) => {
      if (!(profileId in prev)) return prev;
      const { [profileId]: _drop, ...rest } = prev;
      return rest;
    });

  const choose = useCallback(
    (item: PublisherInboxItem, ref: { id: number; name: string } | null) => {
      setChosen((prev) => ({
        ...prev,
        [item.profileId]: ref ? { id: ref.id, name: ref.name, created: false } : null
      }));
      clearError(item.profileId);
    },
    []
  );

  const createByName = useCallback(
    async (item: PublisherInboxItem) => {
      const id = item.profileId;
      if (busyIds.has(id)) return;
      setBusyIds((prev) => new Set(prev).add(id));
      clearError(id);
      try {
        const p = await api.createPublisher({ name: item.name.trim() });
        add(p);
        setChosen((prev) => ({ ...prev, [id]: { id: p.id, name: p.name, created: true } }));
      } catch (e) {
        logger.warn('inbox/publishers', 'パブリッシャーを作れませんでした', { e });
        const message = e instanceof Error ? e.message : 'パブリッシャーを作れませんでした';
        setErrors((prev) => ({ ...prev, [id]: message }));
        if (e instanceof ApiError && e.status === 409) reload();
      } finally {
        setBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [busyIds, add, reload]
  );

  const errorOf = useCallback(
    (item: PublisherInboxItem) => errors[item.profileId] ?? null,
    [errors]
  );
  const isCreating = useCallback(
    (item: PublisherInboxItem) => busyIds.has(item.profileId),
    [busyIds]
  );

  return { selectionOf, choose, createByName, errorOf, isCreating };
}
