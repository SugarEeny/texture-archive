import { useCallback, useMemo, useState } from 'react';
import type { useFileSlots } from '../../hooks/useFileSlots';

export interface AddFileListModalState {
  slotId: string;
  initialFile?: File;
}

type SlotsSource = Pick<ReturnType<typeof useFileSlots>, 'fileSlots' | 'selectedSlotId'>;

/**
 * 追加ページのファイル一覧モーダルの開閉。
 * 狭い幅では FileSlotTabs / カードが 2 つ同時にマウントされるので、状態は Shell に 1 つだけ持ち、
 * モーダルは Shell の単一ホスト（AddFileListModalHost）で描く。
 *
 * - open: 指定スロット（任意で初期選択ファイル）で開く
 * - openForSelected: 選択中スロット（無効なら先頭）で開く。そのスロットに手元ファイルが無いときは undefined（ボタンを隠す）
 */
export function useAddFileListModal({ fileSlots, selectedSlotId }: SlotsSource) {
  const [state, setState] = useState<AddFileListModalState | null>(null);

  const open = useCallback((slotId: string, initialFile?: File) => {
    setState({ slotId, initialFile });
  }, []);
  const close = useCallback(() => setState(null), []);

  const target = fileSlots.find((s) => s.id === selectedSlotId) ?? fileSlots[0];
  // 一覧モーダルは手元の File を前提にするので、開く対象のスロットに手元ファイルがあるときだけ開ける
  const targetId = target && target.files.length > 0 ? target.id : undefined;

  return useMemo(
    () => ({
      state,
      open,
      close,
      openForSelected: targetId !== undefined ? () => open(targetId) : undefined
    }),
    [state, open, close, targetId]
  );
}
