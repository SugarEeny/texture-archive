import { useEffect } from 'react';
import { useCurrentContent } from '../contexts/CurrentContentContext';

export function useSyncSidebarTitle(id: number | undefined, title: string | undefined) {
  const { setCurrentContent } = useCurrentContent();
  useEffect(() => {
    if (id != null && title != null) setCurrentContent({ id, title });
    // クリーンアップしない — サイドバーの isContentSubView で表示制御するため
  }, [id, title, setCurrentContent]);
}
