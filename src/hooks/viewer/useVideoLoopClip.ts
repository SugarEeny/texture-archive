/**
 * 責務: A-B 区間リピート用の区間クリップ（原画質のまま A-B を切り出した mp4）の生成要求・
 *       ポーリング・再要求判定を行う route-local フック。実際の <video> ソース差し替え
 *       （enterClip/exitClip）は行わない — 準備できたクリップ（readyClip）を返すだけで、
 *       「いつ差し替えるか」は呼び出し元（オーケストレータ、巻き戻しの瞬間）の責務。
 * 利用元: useVideoViewerOrchestrator
 * 依存: api.getVideoClip（services/api）/
 *       isClipEligible・segmentMatchesRange（utils/videoClip）/ useDebouncedValue
 * 注意: クリップが今の A/B と 1 コマ以内で一致している限り再要求しない（readyClip を保持する）。
 *       一致しなくなったら A/B(ms) を 800ms デバウンスしてから再要求する（微調整のたびに
 *       作り直さない）。failed/unsupported/ポーリングタイムアウト(90秒)/ネットワーク
 *       エラーは `${a}:${b}` をキーに「二度と要求しない」記録をして諦める（ユーザーには
 *       何も見せず、呼び出し元は readyClip=null のまま従来の低精度シークへ回り続ける）。
 *       content/file/音声トラックが変わったら要求空間（readyClip・諦め記録）を丸ごと
 *       リセットする。アンマウント時は必ず exitClip() を呼ぶ（ビューアーを閉じて
 *       ミニプレイヤー化した後にクリップの断片を鳴らし続けないため）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import type { VideoClip, VideoPlaybackDescriptor } from '../../types/video';
import { isClipEligible, segmentMatchesRange } from '../../utils/videoClip';
import { useDebouncedValue } from '../useDebouncedValue';
import type { LoopPhase } from '../../utils/loopRange';

const REQUEST_DEBOUNCE_MS = 800;
const POLL_TIMEOUT_MS = 90_000;
const DEFAULT_RETRY_AFTER_MS = 500;

export interface UseVideoLoopClipArgs {
  contentId: number;
  fileIndex: number;
  audioTrackIndex: number;
  /** descriptor.mode。descriptor 未取得時は null */
  descriptorMode: VideoPlaybackDescriptor['mode'] | null;
  loopPhase: LoopPhase;
  /** ループ A 点（ms）。armed/looping 以外は null */
  aMs: number | null;
  /** ループ B 点（ms）。looping 以外は null */
  bMs: number | null;
  /** 一致判定の 1 コマの長さに使う fps。不明・未指定は 1/30 秒相当 */
  frameRate?: number | null;
  /** アンマウント時に呼ぶ。クリップ再生中のまま離脱しないための安全網 */
  exitClip: () => void;
}

export interface UseVideoLoopClipResult {
  /** 今の A-B を覆っている生成済みクリップ。無ければ null（呼び出し元は従来どおり seek する） */
  readyClip: VideoClip | null;
}

export function useVideoLoopClip(args: UseVideoLoopClipArgs): UseVideoLoopClipResult {
  const {
    contentId,
    fileIndex,
    audioTrackIndex,
    descriptorMode,
    loopPhase,
    aMs,
    bMs,
    frameRate,
    exitClip
  } = args;

  const eligible =
    loopPhase === 'looping' &&
    aMs != null &&
    bMs != null &&
    isClipEligible({ mode: descriptorMode, aMs, bMs });

  const debouncedA = useDebouncedValue(aMs, REQUEST_DEBOUNCE_MS);
  const debouncedB = useDebouncedValue(bMs, REQUEST_DEBOUNCE_MS);

  const [readyClip, setReadyClip] = useState<VideoClip | null>(null);
  const readyClipRef = useRef<VideoClip | null>(null);
  const giveUpKeysRef = useRef<Set<string>>(new Set());

  const setReady = useCallback((next: VideoClip | null) => {
    readyClipRef.current = next;
    setReadyClip(next);
  }, []);

  // content/file/音声トラックが変わったら要求空間（諦め記録・保持中の readyClip）を作り直す
  useEffect(() => {
    giveUpKeysRef.current = new Set();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 要求空間リセット時の readyClip クリア
    setReady(null);
  }, [contentId, fileIndex, audioTrackIndex, setReady]);

  useEffect(() => {
    if (!eligible || debouncedA == null || debouncedB == null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 不適格化時は保持中の readyClip を破棄
      setReady(null);
      return;
    }
    const current = readyClipRef.current;
    if (current && segmentMatchesRange(current, debouncedA, debouncedB, frameRate ?? null)) return;

    const key = `${debouncedA}:${debouncedB}`;
    if (giveUpKeysRef.current.has(key)) return;

    let cancelled = false;
    let elapsedMs = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = () => {
      void api
        .getVideoClip(contentId, {
          fileIndex,
          startMs: debouncedA,
          endMs: debouncedB,
          audioTrackIndex
        })
        .then((res) => {
          if (cancelled) return;
          if (
            res.status === 'ready' &&
            res.fileName &&
            res.startMs != null &&
            res.endMs != null &&
            res.periodSec != null &&
            res.mime &&
            res.parts
          ) {
            setReady({
              contentId,
              fileName: res.fileName,
              startMs: res.startMs,
              endMs: res.endMs,
              periodSec: res.periodSec,
              mime: res.mime,
              parts: res.parts
            });
            return;
          }
          if (res.status === 'pending') {
            const retryAfterMs = res.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
            elapsedMs += retryAfterMs;
            if (elapsedMs >= POLL_TIMEOUT_MS) {
              giveUpKeysRef.current.add(key);
              return;
            }
            timer = setTimeout(poll, retryAfterMs);
            return;
          }
          giveUpKeysRef.current.add(key); // failed / unsupported
        })
        .catch(() => {
          if (!cancelled) giveUpKeysRef.current.add(key);
        });
    };
    poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    eligible,
    debouncedA,
    debouncedB,
    frameRate,
    contentId,
    fileIndex,
    audioTrackIndex,
    setReady
  ]);

  useEffect(() => () => exitClip(), [exitClip]);

  return { readyClip };
}
