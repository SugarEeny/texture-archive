import { useCallback, useState } from 'react';
import { NON_IMAGE_ZIP_GUIDE } from '../../utils/nonImageZipGuide';

/** 画像系の作品形式で弾いた主スロットのドロップ（「その他ファイルにする」で入れ直すために覚える） */
export function useRejectedDrop() {
  const [rejectedDrop, setRejectedDrop] = useState<{ slotId: string; files: File[] } | null>(null);
  const clearRejectedDrop = useCallback(() => setRejectedDrop(null), []);

  /** 画像以外入りのアーカイブを弾いた時の通知。主スロットだけ入れ直しの操作つき案内にする */
  const rejectNonImageDrop = useCallback(
    (slotType: string, slotId: string, files: File[], setError: (msg: string | null) => void) => {
      if (slotType === 'main') {
        setRejectedDrop({ slotId, files });
        setError(NON_IMAGE_ZIP_GUIDE);
      } else {
        setError('アーカイブに画像以外のファイルが含まれています');
      }
    },
    []
  );
  return { rejectedDrop, rejectNonImageDrop, clearRejectedDrop };
}
