/**
 * ビューアー内モーダルの open 状態を一元管理するフック。
 *
 * 利用元: ContentsReadPage (ViewerBody)
 * 依存: useBrowserBackDismiss
 *
 * 注意:
 *   - ブラウザ戻るボタンで開いているモーダルだけを閉じる挙動を内包する
 *   - anyModalOpen が true の間は useViewerKeyboard のページ送りが無効化される
 *   - ページ情報フロー (selecting/open) および ブックマーク一覧 (listOpen) は
 *     usePageInfoFlow が直接管理するため、ここには含まない
 */
import { useState } from 'react';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';

export function useViewerModals() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [variantOpen, setVariantOpen] = useState(false);

  useBrowserBackDismiss(settingsOpen, () => setSettingsOpen(false));
  useBrowserBackDismiss(variantOpen, () => setVariantOpen(false));

  const anyModalOpen = settingsOpen || variantOpen;

  return {
    settingsOpen,
    setSettingsOpen,
    variantOpen,
    setVariantOpen,
    anyModalOpen
  };
}
