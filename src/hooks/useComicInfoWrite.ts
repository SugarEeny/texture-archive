/**
 * 責務: cbz へ ComicInfo.xml を書き込む一連の操作（確認 → 書き込み → 結果）の状態機械
 * 利用元: ComicInfoWriteFooter（ComicInfoPreviewModal 内の footer）
 * 依存: api.writeComicInfo
 * 注意: write() は confirm 段からしか呼べない（idle で呼んでも API を叩かない。誤操作防止）。
 *       skipped-foreign はエラーではなく confirm 段へ戻し、上書きチェックを促す notice を出す。
 */
import { useCallback, useState } from 'react';
import { api } from '../services/api';
import type { ComicInfoWriteResponse } from '../types/comicInfo';

export type ComicInfoWritePhase = 'idle' | 'confirm' | 'writing' | 'done' | 'error';

type WrittenResult = Extract<ComicInfoWriteResponse, { status: 'written' }>;

interface UseComicInfoWriteResult {
  phase: ComicInfoWritePhase;
  overwriteForeign: boolean;
  notice: string | null;
  error: string | null;
  result: WrittenResult | null;
  begin: () => void;
  cancel: () => void;
  setOverwriteForeign: (value: boolean) => void;
  write: () => void;
  reset: () => void;
}

const SKIPPED_FOREIGN_NOTICE =
  '他のツールの ComicInfo.xml があるためスキップしました。上書きするにはチェックを入れてください';

export function useComicInfoWrite(
  contentId: number,
  { onWritten }: { onWritten: () => void }
): UseComicInfoWriteResult {
  const [phase, setPhase] = useState<ComicInfoWritePhase>('idle');
  const [overwriteForeign, setOverwriteForeign] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WrittenResult | null>(null);

  const begin = useCallback(() => {
    setPhase('confirm');
    setNotice(null);
  }, []);

  const cancel = useCallback(() => {
    setPhase('idle');
    setOverwriteForeign(false);
    setNotice(null);
  }, []);

  const write = useCallback(() => {
    if (phase !== 'confirm') return;
    setPhase('writing');
    api
      .writeComicInfo(contentId, { overwriteForeign })
      .then((res) => {
        if (res.status === 'skipped-foreign') {
          setNotice(SKIPPED_FOREIGN_NOTICE);
          setPhase('confirm');
          return;
        }
        setResult(res);
        setPhase('done');
        onWritten();
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'ComicInfo.xml の書き込みに失敗しました');
        setPhase('error');
      });
  }, [phase, contentId, overwriteForeign, onWritten]);

  const reset = useCallback(() => {
    setPhase('idle');
    setOverwriteForeign(false);
    setNotice(null);
    setError(null);
    setResult(null);
  }, []);

  return {
    phase,
    overwriteForeign,
    notice,
    error,
    result,
    begin,
    cancel,
    setOverwriteForeign,
    write,
    reset
  };
}
