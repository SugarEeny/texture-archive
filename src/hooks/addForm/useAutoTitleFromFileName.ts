import { useEffect, useRef } from 'react';
import { stripFileExtension } from '../../utils/fileUtils';

/**
 * メインファイル投下時、タイトルが空なら拡張子除去名を自動入力する。
 * 既入力時は上書きしない。ファイル名が変化した遷移時のみ発火（ref ガード）。
 */
export function useAutoTitleFromFileName(
  fileName: string | undefined,
  title: string,
  setTitle: (v: string) => void
) {
  const prev = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (fileName && fileName !== prev.current && !title.trim()) {
      setTitle(stripFileExtension(fileName));
    }
    prev.current = fileName;
  }, [fileName, title, setTitle]);
}
