import { useEffect, useRef, useState } from 'react';
import { logger } from '../../utils/logger';
import type { RelationSubmission } from './relationForm';

/**
 * 確定の実行。二重送信を止め、成功で閉じ、失敗はダイアログに残す。
 * 保存中でもブラウザの戻るなどで閉じられるので、閉じた後の失敗は lateError で別に返す。
 */
export function useRelationSubmit(
  open: boolean,
  onSubmit: (submission: RelationSubmission) => void | Promise<void>,
  close: () => void
) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lateError, setLateError] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  const busyRef = useRef(false);
  /** 開閉のたびに進む。保存を始めた時の値と違えば、そのダイアログはもう無い */
  const sessionRef = useRef(0);

  // 開き直したダイアログに前の保存の状態を持ち込まない
  if (open !== prevOpen) {
    setPrevOpen(open);
    setSubmitting(false);
    setError(null);
  }

  useEffect(
    () => () => {
      sessionRef.current += 1;
      busyRef.current = false;
    },
    [open]
  );

  const submit = async (submission: RelationSubmission | null) => {
    if (!submission || busyRef.current) return;
    const session = sessionRef.current;
    busyRef.current = true;
    setSubmitting(true);
    setError(null);
    setLateError(null);
    try {
      await onSubmit(submission);
      // 閉じられた後は閉じ直さない（親が次の行のために開き直しているかもしれない）
      if (session === sessionRef.current) close();
    } catch (err) {
      logger.error('relations', '関連付けの保存に失敗しました', err);
      const message = err instanceof Error ? err.message : '保存できませんでした';
      if (session !== sessionRef.current) {
        setLateError(message);
        return;
      }
      setError(message);
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  return { submit, submitting, error, lateError, dismissLateError: () => setLateError(null) };
}
