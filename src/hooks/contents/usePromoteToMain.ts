/**
 * 責務: 「本体にする」の確認ダイアログの状態機械（開く → 送信 → 成功 / 失敗）
 * 利用元: 編集ページのタブの「⋯」（EditContentShell）/ 作品詳細のバリアントのカード
 * 依存: api.promoteContent
 * 注意: 成功したら onPromoted を呼ぶだけでダイアログは閉じる。遷移（replace）は呼び出し側が行う
 *       （入れ替え後は URL の :id が本体でなくなるため）。送信中は閉じられない。
 *       記事の本文の張り替えに失敗したものがある（failedArticleIds）ときは、ダイアログを開いたまま
 *       failedCount を出し、閉じた時点で onPromoted を呼ぶ（遷移すると警告を出す場所が消えるため）。
 */
import { useCallback, useRef, useState } from 'react';
import { api } from '../../services/api';
import type { PromoteContentResult } from '../../services/api/contentFamilyApi';
import type { PromoteFamilyItem } from '../../utils/promotePreview';

/** ダイアログを開く材料。targetId が新しい本体になるバリアント */
export interface PromoteRequest {
  targetId: number;
  items: PromoteFamilyItem[];
}

interface UsePromoteToMainResult {
  request: PromoteRequest | null;
  submitting: boolean;
  error: string | null;
  /** 入れ替えは成功したが本文を張り替えられなかった記事の数（0 = 警告なし） */
  failedCount: number;
  open: (request: PromoteRequest) => void;
  close: () => void;
  confirm: () => void;
}

export function usePromoteToMain({
  onPromoted
}: {
  onPromoted: (result: PromoteContentResult) => void;
}): UsePromoteToMainResult {
  const [request, setRequest] = useState<PromoteRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<PromoteContentResult | null>(null);
  // 二重送信を state の更新待ちなしで止める
  const inFlight = useRef(false);

  const open = useCallback((next: PromoteRequest) => {
    setError(null);
    setRequest(next);
  }, []);

  const close = useCallback(() => {
    if (inFlight.current) return;
    setRequest(null);
    setError(null);
    if (done) {
      setDone(null);
      onPromoted(done);
    }
  }, [done, onPromoted]);

  const confirm = useCallback(() => {
    if (!request || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    api.promoteContent(request.targetId).then(
      (result) => {
        inFlight.current = false;
        setSubmitting(false);
        if (result.failedArticleIds.length > 0) {
          setDone(result);
          return;
        }
        setRequest(null);
        onPromoted(result);
      },
      (e: unknown) => {
        inFlight.current = false;
        setSubmitting(false);
        setError(e instanceof Error ? e.message : '本体の入れ替えに失敗しました');
      }
    );
  }, [request, onPromoted]);

  return {
    request,
    submitting,
    error,
    failedCount: done?.failedArticleIds.length ?? 0,
    open,
    close,
    confirm
  };
}
