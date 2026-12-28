/**
 * 責務: 区間の詳細調整モーダルの下書き（A/B の調整中の値）・音声の刻み・変更の有無を持つ
 * 利用元: 区間の詳細調整モーダル（WaveformDetail の range / onRangeChange、LoopTimeStepperRow）
 * 依存: utils/loopDraft（setDraftEdge / snapToFrame / frameAt / frameBefore）
 * 注意:
 *   - initial は開いた時点の区間（秒）。以降の変化は無視する（モーダルを開き直すと作り直す前提）。dirty / reset の基準
 *   - 端の更新は必ず setDraftEdge を通す（MIN_LOOP_SEC を守り、A と B は入れ替わらない）
 *   - fps あり（動画）: setEdge はコマ頭へ吸着、nudge は 1 コマ。戻す側は frameBefore なので
 *     コマ境界ちょうどなら 1 つ前、途中なら含むコマの頭へ動く
 *   - fps なし（音声）: nudge は選んだ刻み（既定 0.1 秒）。刻みは動画では使わない
 */
import { useState } from 'react';
import {
  frameAt,
  frameBefore,
  setDraftEdge,
  snapToFrame,
  type LoopDraft
} from '../../utils/loopDraft';

export type NudgeStep = 0.01 | 0.1 | 1;
export const NUDGE_STEPS: NudgeStep[] = [0.01, 0.1, 1];

interface Args {
  initial: LoopDraft;
  duration: number;
  fps?: number;
}

export function useLoopDetailDraft({ initial, duration, fps }: Args) {
  const [start] = useState(initial);
  const [draft, setDraft] = useState<LoopDraft>(initial);
  const [step, setStep] = useState<NudgeStep>(0.1);

  const setEdge = (edge: 'a' | 'b', t: number) => {
    const target = fps ? snapToFrame(t, fps) : t;
    setDraft((d) => setDraftEdge(d, edge, target, duration));
  };

  const nudge = (edge: 'a' | 'b', dir: -1 | 1) => {
    setDraft((d) => {
      const t = d[edge];
      if (fps) {
        const n = dir > 0 ? frameAt(t, fps) + 1 : frameBefore(t, fps);
        return setDraftEdge(d, edge, Math.round((n / fps) * 1000) / 1000, duration);
      }
      return setDraftEdge(d, edge, t + dir * step, duration);
    });
  };

  const reset = () => setDraft(start);
  const dirty = draft.a !== start.a || draft.b !== start.b;

  return { draft, setDraft, setEdge, nudge, step, setStep, dirty, reset };
}
