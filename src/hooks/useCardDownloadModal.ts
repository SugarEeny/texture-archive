import { useCallback, useState } from 'react';
import { api } from '../services/api';
import type { ContentDetail } from '../types/ui';

interface UseCardDownloadModal {
  open: boolean;
  /** 取得済みの詳細。取得中は null */
  content: ContentDetail | null;
  isLoading: boolean;
  error: string | null;
  openDownloadModal: (contentId: number) => void;
  closeModal: () => void;
}

/**
 * 一覧カードのメニューから開くダウンロードモーダルの状態を管理する。
 *
 * 一覧の payload には各バリアントの `files` が含まれない（`CARD_VARIANT_SELECT`）ため、
 * 開くときに詳細を取り直す。state をページ側に置くのは、仮想リストでカードが
 * アンマウントされてもモーダルが消えないようにするため（`useCardVariantModal` と同じ方針）。
 */
export function useCardDownloadModal(): UseCardDownloadModal {
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState<ContentDetail | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openDownloadModal = useCallback((contentId: number) => {
    setOpen(true);
    setContent(null);
    setError(null);
    setIsLoading(true);
    api
      .getContent(contentId)
      .then(setContent)
      .catch((e) => setError(e instanceof Error ? e.message : '作品の取得に失敗しました'))
      .finally(() => setIsLoading(false));
  }, []);

  const closeModal = useCallback(() => {
    setOpen(false);
    setContent(null);
    setError(null);
  }, []);

  return { open, content, isLoading, error, openDownloadModal, closeModal };
}
