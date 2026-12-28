/**
 * 責務: ブックマークリストの連続再生で、画像・小説の項目を一定時間の後に次へ送る。
 * 利用元: 画像・小説ビューアーの配線
 * 依存: utils/bookmarkListPlayback の AdvanceRule
 * 注意: rule が timer で active の間だけタイマーを張る。rule / stepKey が変わったら張り直す
 *       （同じ規則でも次の項目へ移ったら新しく数え直すため stepKey を渡す）。
 */
import { useEffect, useEffectEvent } from 'react';
import type { AdvanceRule } from '../../utils/bookmarkListPlayback';

export interface UseBookmarkListTimedAdvanceArgs {
  rule: AdvanceRule | null;
  active: boolean;
  /** 手順が変わったら張り直すための鍵（bookmarkId など） */
  stepKey?: string | number;
  onAdvance: () => void;
}

export function useBookmarkListTimedAdvance(args: UseBookmarkListTimedAdvanceArgs): void {
  const { rule, active, stepKey, onAdvance } = args;
  const fire = useEffectEvent(onAdvance);
  const ms = rule?.type === 'timer' ? rule.ms : null;

  useEffect(() => {
    if (!active || ms == null) return;
    const id = setTimeout(() => fire(), ms);
    return () => clearTimeout(id);
  }, [active, ms, stepKey]);
}
