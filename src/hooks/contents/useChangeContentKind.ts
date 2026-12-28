/**
 * 責務: 「作品の種類を変える」の送信（送信中 → 成功 / 失敗）
 * 利用元: ChangeContentKindDialog
 * 依存: api.changeContentKind
 * 注意: 成功したら onChanged を呼ぶだけ。閉じる・遷移（新しい種類の編集画面へ）は呼び出し側が行う。
 *       送信中は二重に送らず、ダイアログも閉じられない（canClose）。
 */
import { useCallback, useRef, useState } from 'react';
import type {
  KindChangeBody,
  KindChangeResponse
} from '../../../server/routes/contents/kindChangeTypes';
import { api } from '../../services/api';

export function useChangeContentKind({
  contentId,
  onChanged
}: {
  contentId: number;
  onChanged: (result: KindChangeResponse) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 二重送信を state の更新待ちなしで止める
  const inFlight = useRef(false);

  const submit = useCallback(
    (body: KindChangeBody) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSubmitting(true);
      setError(null);
      api.changeContentKind(contentId, body).then(
        (result) => {
          inFlight.current = false;
          setSubmitting(false);
          onChanged(result);
        },
        (e: unknown) => {
          inFlight.current = false;
          setSubmitting(false);
          setError(e instanceof Error ? e.message : '作品の種類を変えられませんでした');
        }
      );
    },
    [contentId, onChanged]
  );

  return { submitting, error, canClose: !submitting, submit };
}
