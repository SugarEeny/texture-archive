import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { afterModalRewind } from '../utils/modalHistoryStack';
import type { Content } from '../types/ui';
import { resolveActiveItem } from '../utils/cardActiveItem';
import { resolveCardItemUrl } from '../utils/cardItemUrl';
import {
  resolveCardVariantModalMembers,
  type ResolvedVariantMember
} from '../utils/variantDisplay';

interface UseCardVariantModal {
  open: boolean;
  members: ResolvedVariantMember[];
  openVariantModal: (product: Content) => void;
  closeModal: () => void;
  /** モーダルで選ばれたバリアントを続きから開く */
  handleSelect: (id: number) => void;
}

/**
 * 一覧カードのコンテキストメニューから開くバリアント一覧モーダルの状態を管理する。
 * state をページ側に置くのは、仮想リスト（VirtuosoGrid）でカードがアンマウントされても
 * モーダルが消えないようにするため（削除ダイアログ = useDeleteContent と同じ方針）。
 */
export function useCardVariantModal(): UseCardVariantModal {
  const navigate = useNavigate();
  const [target, setTarget] = useState<Content | null>(null);

  const members = useMemo(
    () => resolveCardVariantModalMembers(target?.variantGroup ?? []),
    [target]
  );

  const openVariantModal = useCallback((product: Content) => setTarget(product), []);
  const closeModal = useCallback(() => setTarget(null), []);

  const handleSelect = useCallback(
    (id: number) => {
      if (!target) return;
      // variantGroup の index=0 は本体。resolveActiveItem がその規約で本体/バリアントを解決する
      const index = target.variantGroup?.findIndex((m) => m.id === id) ?? -1;
      const url = resolveCardItemUrl(resolveActiveItem(target, Math.max(index, 0)));
      // 閉じる → モーダルの履歴を巻き戻した後に push する。先に遷移すると巻き戻し go が遷移先を打ち消す
      setTarget(null);
      afterModalRewind(() => navigate(url));
    },
    [target, navigate]
  );

  return { open: target !== null, members, openVariantModal, closeModal, handleSelect };
}
