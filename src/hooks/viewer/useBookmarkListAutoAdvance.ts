/**
 * 責務: ブックマークリストの連続再生で、音声・動画が規則の地点を越えた / 終わった時に
 *       onAdvance を 1 回だけ呼ぶ。
 * 利用元: 音声・動画ビューアーの配線（帯と同じ階層）
 * 依存: utils/loopRange の crossedLoopEnd / utils/mediaClock の readMediaTime /
 *       utils/bookmarkListPlayback の AdvanceRule / HTMLMediaElement の timeupdate・seeking・seeked・ended
 * 注意: range-end / media-seconds は「越えた瞬間」だけ送る（B より後ろへのシークでは送らない）。
 *       active は「いま鳴っているのが手順の作品・ファイルか」を呼び出し側が渡す
 *       （遷移直後に前の曲がまだ鳴っている間の誤発火を防ぐ）。loopActive（A-B ループ中）は送らない。
 *       rule が変わるか active が false の間は 1 回分の発火済みフラグと prev をリセットする。
 */
import { useEffect, useEffectEvent, useRef } from 'react';
import type { RefObject } from 'react';
import { crossedLoopEnd } from '../../utils/loopRange';
import { readMediaTime } from '../../utils/mediaClock';
import type { AdvanceRule } from '../../utils/bookmarkListPlayback';

export interface UseBookmarkListAutoAdvanceArgs {
  mediaRef: RefObject<HTMLMediaElement | null>;
  rule: AdvanceRule | null;
  active: boolean;
  loopActive: boolean;
  onAdvance: () => void;
}

export function useBookmarkListAutoAdvance(args: UseBookmarkListAutoAdvanceArgs): void {
  const { mediaRef, rule, active, loopActive, onAdvance } = args;
  const firedRef = useRef(false);
  const prevRef = useRef(0);
  const loopRef = useRef(loopActive);
  loopRef.current = loopActive;

  // rule は毎回作り直されても張り直さないよう、型と境界の値（プリミティブ）で依存を取る
  const type = rule?.type ?? null;
  const edge =
    rule?.type === 'range-end' ? rule.endSec : rule?.type === 'media-seconds' ? rule.atSec : null;

  const fire = useEffectEvent(() => {
    if (firedRef.current || loopRef.current) return;
    firedRef.current = true;
    onAdvance();
  });

  useEffect(() => {
    firedRef.current = false;
    const el = mediaRef.current;
    if (!el || !active || !type) return;
    prevRef.current = readMediaTime(el);

    if (type === 'track-end' || type === 'file-end') {
      const onEnded = () => fire();
      el.addEventListener('ended', onEnded);
      return () => el.removeEventListener('ended', onEnded);
    }
    if (edge == null) return;

    const onTime = () => {
      const cur = readMediaTime(el);
      const crossed = crossedLoopEnd(prevRef.current, cur, edge);
      prevRef.current = cur;
      if (crossed) fire();
    };
    const onSeek = () => {
      prevRef.current = readMediaTime(el);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('seeking', onSeek);
    el.addEventListener('seeked', onSeek);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('seeking', onSeek);
      el.removeEventListener('seeked', onSeek);
    };
  }, [mediaRef, type, edge, active]);
}
