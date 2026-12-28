import { useCallback, useMemo } from 'react';
import { NON_IMAGE_ZIP_ACTION_LABEL, NON_IMAGE_ZIP_GUIDE } from '../../utils/nonImageZipGuide';

interface Params {
  error: string | null;
  setError: (msg: string | null) => void;
  /** 実際に作品形式を書き換える関数 */
  setContentTypeId: (id: string) => void;
  files: {
    mainSlotZipHasNonImages: boolean | null;
    /** 画像系の作品形式で弾いた主スロットのドロップ（無ければ null） */
    rejectedDrop: { slotId: string; files: File[] } | null;
    clearRejectedDrop: () => void;
    handleFileDrop: (slotId: string, files: File[], contentTypeOverride?: string) => Promise<void>;
  };
}

/**
 * 画像以外が入った zip と画像系の作品形式（manga / cg）の食い違いを、
 * 「その他ファイルにする」操作つきの案内で解く。購入・購読・SNS の追加ページで共通
 */
export function useNonImageZipSuggestion({ error, setError, setContentTypeId, files }: Params) {
  const { mainSlotZipHasNonImages, rejectedDrop, clearRejectedDrop, handleFileDrop } = files;

  // 手で manga / cg を選んだ時、既に画像以外入りの zip があれば案内する（選択自体は止めない）
  const wrappedSetContentTypeId = useCallback(
    (id: string) => {
      if (['manga', 'cg'].includes(id) && mainSlotZipHasNonImages === true) {
        // 古い弾き履歴を使い回さない（この案内は既にあるファイルへのもの）
        clearRejectedDrop();
        setError(NON_IMAGE_ZIP_GUIDE);
      }
      setContentTypeId(id);
    },
    [mainSlotZipHasNonImages, setError, setContentTypeId, clearRejectedDrop]
  );

  const errorAction = useMemo(() => {
    if (error !== NON_IMAGE_ZIP_GUIDE) return undefined;
    return {
      label: NON_IMAGE_ZIP_ACTION_LABEL,
      onClick: () => {
        setError(null);
        setContentTypeId('files');
        if (rejectedDrop) {
          // 作品形式の state 更新を待たず、files として検査し直して入れる
          void handleFileDrop(rejectedDrop.slotId, rejectedDrop.files, 'files');
          clearRejectedDrop();
        }
      }
    };
  }, [error, setError, setContentTypeId, rejectedDrop, handleFileDrop, clearRejectedDrop]);

  return { setContentTypeId: wrappedSetContentTypeId, errorAction };
}
