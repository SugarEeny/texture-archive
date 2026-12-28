/**
 * 責務: 拡大して全体 peaks の粗さでは足りないとき（pickLevel の needsWindow）だけ、
 *       表示範囲を少し広げた窓の細かい peaks をサーバーから取る
 * 利用元: 区間の詳細調整モーダル（波形ビュー。useWaveformPeaks の levels と組で使う）
 * 依存: waveformApi（getPeaksWindow）/ utils/waveformPeaks（decodePeaks / pickLevel）/ types/waveform（窓の上限）
 * 注意:
 *   - 要求は DEBOUNCE_MS 待ってから出し、キー変更・アンマウントで前の要求を AbortController で取り消す
 *   - 窓の始点は表示幅の 1/4 刻みに揃え、同じ窓なら LRU（LRU_SIZE 件）から返す。
 *     長さは表示幅の 2 倍、PEAKS_WINDOW_MAX_SEC と n <= PEAKS_WINDOW_MAX_BUCKETS に収める
 *   - 今出ている窓が表示範囲を覆い、粗さも足りていれば取り直さない（ドラッグ中の連打を避ける）
 *   - 復号した窓の startSec は 0 なので start に差し替えて使う
 *   - needsWindow でなければ null を返す（呼び出し側は levels の段を使う）。失敗は null のまま logger に残す
 *   - effect 内の setState は LRU 命中時のみ同期（別キーの窓へ切り替える意図的なもの）。
 *     テストは resetWaveformWindowForTest()
 */
import { useEffect, useState } from 'react';
import { getPeaksWindow } from '../../services/api/waveformApi';
import {
  PEAKS_WINDOW_MAX_BUCKETS,
  PEAKS_WINDOW_MAX_SEC,
  type WaveformPeaks
} from '../../types/waveform';
import { logger } from '../../utils/logger';
import { decodePeaks, pickLevel, type PeaksView } from '../../utils/waveformPeaks';

export const DEBOUNCE_MS = 200;
const LRU_SIZE = 16;
const COVER_BUCKET_TOLERANCE = 1.5;

const lru = new Map<string, WaveformPeaks>();

function lruGet(key: string): WaveformPeaks | undefined {
  const v = lru.get(key);
  if (v) {
    lru.delete(key);
    lru.set(key, v);
  }
  return v;
}

function lruSet(key: string, v: WaveformPeaks): void {
  lru.delete(key);
  lru.set(key, v);
  if (lru.size > LRU_SIZE) lru.delete(lru.keys().next().value as string);
}

/** テスト専用: LRU を捨てる */
export function resetWaveformWindowForTest(): void {
  lru.clear();
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

interface WindowSpec {
  start: number;
  end: number;
  n: number;
}

/** 表示範囲から窓を決める。始点は span/4 刻み、長さは span*2（上限あり） */
export function planWindow(view: PeaksView, secPerPixel: number): WindowSpec {
  const step = view.spanSec / 4;
  const start = round3(Math.max(0, Math.floor((view.startSec - step) / step) * step));
  const len = Math.min(PEAKS_WINDOW_MAX_SEC, view.spanSec * 2);
  const n = Math.max(1, Math.min(PEAKS_WINDOW_MAX_BUCKETS, Math.ceil(len / secPerPixel)));
  return { start, end: round3(start + len), n };
}

interface Args {
  contentId: number;
  fileIndex?: number;
  audioIndex?: number;
  levels: WaveformPeaks[] | undefined;
  view: PeaksView;
  widthPx: number;
}

export function useWaveformWindow({
  contentId,
  fileIndex = 0,
  audioIndex = 0,
  levels,
  view,
  widthPx
}: Args): WaveformPeaks | null {
  const spp = widthPx > 0 ? view.spanSec / widthPx : 0;
  const needsWindow = !!levels && spp > 0 && pickLevel(levels, spp).needsWindow;
  const scope = `${contentId}:${fileIndex}:${audioIndex}`;
  const [shown, setShown] = useState<{ scope: string; peaks: WaveformPeaks } | null>(null);

  const current = shown && shown.scope === scope ? shown.peaks : null;
  const covered =
    !!current &&
    current.startSec <= view.startSec &&
    current.startSec + (current.data.length / 2) * current.bucketSec >=
      view.startSec + view.spanSec &&
    current.bucketSec <= spp * COVER_BUCKET_TOLERANCE;

  const plan = needsWindow && !covered ? planWindow(view, spp) : null;
  const planKey = plan ? `${scope}:${plan.start}:${plan.end}:${plan.n}` : null;

  useEffect(() => {
    if (!plan || !planKey) return;
    const hit = lruGet(planKey);
    if (hit) {
      // 取得済みの窓へ切り替えるだけの同期 setState（意図的）
      setShown({ scope, peaks: hit });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getPeaksWindow(
        contentId,
        { fileIndex, audioIndex, start: plan.start, end: plan.end, n: plan.n },
        controller.signal
      )
        .then((buf) => {
          const peaks = { ...decodePeaks(buf), startSec: plan.start };
          lruSet(planKey, peaks);
          if (!controller.signal.aborted) setShown({ scope, peaks });
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          logger.warn('useWaveformWindow', '波形の窓の取得に失敗', { err: String(e) });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // plan は planKey から決まる（planKey が同じなら中身も同じ）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, scope, contentId, fileIndex, audioIndex]);

  return needsWindow ? current : null;
}
