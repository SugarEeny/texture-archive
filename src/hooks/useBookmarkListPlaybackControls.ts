import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  endPlayback,
  nextStep,
  prevStep,
  startPlayback,
  type StartPlaybackArgs
} from '../utils/bookmarkListPlaybackStore';

/**
 * 連続再生の操作。ストアを動かし、返ってきた手順の URL へ移る。
 * start はリストのページへ戻れるよう履歴に積み、next / prev は置き換える。
 * 最後を越えた next は終了するだけで遷移しない。
 */
export function useBookmarkListPlaybackControls() {
  const navigate = useNavigate();
  const start = useCallback(
    (args: StartPlaybackArgs) => {
      const step = startPlayback(args);
      if (step) navigate(step.url);
    },
    [navigate]
  );
  const next = useCallback(() => {
    const step = nextStep();
    if (step) navigate(step.url, { replace: true });
  }, [navigate]);
  const prev = useCallback(() => {
    const step = prevStep();
    if (step) navigate(step.url, { replace: true });
  }, [navigate]);
  const end = useCallback(() => endPlayback(), []);
  return { start, next, prev, end };
}
