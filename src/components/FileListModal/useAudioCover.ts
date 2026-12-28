import { useState, useCallback, useRef, useEffect } from 'react';
import { isAudioFile, extractAudioCover } from '../../utils/fileUtils';
import type { SelectedItem } from './types';

export function useAudioCover(item: SelectedItem | null) {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const prevCoverRef = useRef<string | null>(null);

  useEffect(() => {
    if (item?.type !== 'file' || !isAudioFile(item.file.name)) {
      if (prevCoverRef.current) URL.revokeObjectURL(prevCoverRef.current);
      prevCoverRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- ObjectURL ライフサイクルと表示状態の同期
      setCoverUrl(null);
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(item.file);
    setAudioUrl(url);
    let cancelled = false;
    extractAudioCover(item.file).then((cover) => {
      if (cancelled) {
        if (cover) URL.revokeObjectURL(cover);
        return;
      }
      if (prevCoverRef.current) URL.revokeObjectURL(prevCoverRef.current);
      prevCoverRef.current = cover;
      setCoverUrl(cover);
    });
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [item]);

  // カバーURLの所有権を転送する。呼び出し後、cleanup で revoke されない。
  const detachCover = useCallback(() => {
    const url = prevCoverRef.current;
    prevCoverRef.current = null;
    return url;
  }, []);

  return { coverUrl, audioUrl, detachCover };
}
