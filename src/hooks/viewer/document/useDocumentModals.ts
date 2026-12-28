/**
 * 責務: 文章ビューアー内モーダル（設定 / 目次・しおり / 注釈編集 / バリアント）の open 状態管理。
 * 利用元: useDocumentViewerOrchestrator
 * 依存: useBrowserBackDismiss（modalHistoryStack 経由。ブラウザ戻るで一番上のモーダルだけ閉じる。
 *       目次 → しおり編集のように重ねても、上を閉じて下が閉じることはない）
 * 注意: anyModalOpen が true の間はキーボード・タップのページ送りを無効化する契約。
 *       variantOpen への useBrowserBackDismiss 登録は必須（useVariantSwitchNavigation が
 *       モーダルを閉じた後の巻き戻し go 由来の popstate を合図に切替遷移するため）。
 */
import { useState } from 'react';
import { useBrowserBackDismiss } from '../../useBrowserBackDismiss';
import type { DocumentBookmarkItem } from '../../../components/viewer/document/DocumentTocModal';

export function useDocumentModals() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [annotationOffset, setAnnotationOffset] = useState<number | null>(null);
  const [editingBookmark, setEditingBookmark] = useState<DocumentBookmarkItem | null>(null);
  const [variantOpen, setVariantOpen] = useState(false);

  useBrowserBackDismiss(settingsOpen, () => setSettingsOpen(false));
  useBrowserBackDismiss(tocOpen, () => setTocOpen(false));
  useBrowserBackDismiss(searchOpen, () => setSearchOpen(false));
  useBrowserBackDismiss(annotationOffset !== null, () => setAnnotationOffset(null));
  useBrowserBackDismiss(editingBookmark !== null, () => setEditingBookmark(null));
  useBrowserBackDismiss(variantOpen, () => setVariantOpen(false));

  const anyModalOpen =
    settingsOpen ||
    tocOpen ||
    searchOpen ||
    annotationOffset !== null ||
    editingBookmark !== null ||
    variantOpen;

  return {
    settingsOpen,
    setSettingsOpen,
    tocOpen,
    setTocOpen,
    searchOpen,
    setSearchOpen,
    annotationOffset,
    setAnnotationOffset,
    editingBookmark,
    setEditingBookmark,
    variantOpen,
    setVariantOpen,
    anyModalOpen
  };
}
