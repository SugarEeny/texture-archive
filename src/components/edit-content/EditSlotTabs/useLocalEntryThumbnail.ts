import { useCallback, useState } from 'react';

interface LocalEntryThumbnail {
  slotId: string;
  entryName: string;
  /** 選んだ時のプレビュー URL。スロットの今のプレビューと違えば、別のものへ変わったので無効 */
  preview: string;
}

/**
 * 責務: 新しく足した zip のエントリをサムネにした、というスロットごとの記憶（エントリ名）を持つ。
 * 利用元: EditFileListModalHost（EditSlotModalHost の current に渡す。閉じても覚えるよう常にマウントされる側が持つ）
 * 依存: なし
 * 注意: 本体の thumbnailEntryName は既存ページの ✓ 用なので、手元のエントリ名は混ぜずここへ分けて持つ。
 *       記憶は選んだ時のプレビュー URL を鍵にし、別のページ・フレーム・ファイルを選んだり
 *       リセット・解除したりしてプレビューが変われば、明示的に消さなくても無効になる。
 *       zip はスロットに 1 つまでなので書庫の識別は持たない。
 */
export function useLocalEntryThumbnail() {
  const [saved, setSaved] = useState<LocalEntryThumbnail | null>(null);

  /** 新しいファイルから選んだ時に呼ぶ。エントリ名が無ければ（画像・動画のフレーム）記憶を消す */
  const remember = useCallback((slotId: string, preview: string, entryName?: string) => {
    setSaved(entryName ? { slotId, entryName, preview } : null);
  }, []);

  /** スロットの今のサムネイルが手元のエントリならその名前 */
  const nameFor = useCallback(
    (slotId: string, currentPreview: string | undefined) =>
      saved && saved.slotId === slotId && saved.preview === currentPreview
        ? saved.entryName
        : undefined,
    [saved]
  );

  return { remember, nameFor };
}
