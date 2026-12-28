/**
 * 責務: 区間の詳細調整モーダルの波形用に、作品の全体 peaks（粗い段）を取得して縮小段まで作る。
 *       生成待ち（pending）は retryAfterMs でポーリングし、ready で .peaks を取得 → 復号 → 縮小段を構築する
 * 利用元: 区間の詳細調整モーダル（波形ビュー）
 * 依存: waveformApi（getPeaks / getPeaksFile）/ utils/waveformPeaks（decodePeaks / buildPeakLevels）
 * 注意:
 *   - 同じ (contentId, fileIndex, audioIndex) の取得はモジュールレベルで 1 本に束ねる（dedup）。
 *     購読者が 0 になったら中止して捨てる（途中の要求を取り消す）。完了後は保持しない。
 *     テストは resetWaveformPeaksForTest()
 *   - 失敗（HTTP エラー・復号失敗）は status 'failed'。unsupported（音声ストリーム無し）はそのまま返す
 *   - 状態は {key, result} で持ち、現在のキーと違えば 'loading' に導出する（effect 内で同期 setState しない）
 *   - effect 内の setState は非同期コールバックからだけ呼ぶ
 */
import { useEffect, useMemo, useState } from 'react';
import { getPeaks, getPeaksFile, type PeaksTarget } from '../../services/api/waveformApi';
import type { WaveformPeaks } from '../../types/waveform';
import { logger } from '../../utils/logger';
import { buildPeakLevels, decodePeaks } from '../../utils/waveformPeaks';

export type WaveformPeaksState =
  | { status: 'loading' | 'pending' | 'failed' | 'unsupported' }
  | { status: 'ready'; levels: WaveformPeaks[]; duration: number };

type Settled = Exclude<WaveformPeaksState, { status: 'loading' | 'pending' }>;

const DEFAULT_RETRY_MS = 1000;
const MIN_RETRY_MS = 100;

interface Entry {
  controller: AbortController;
  refs: number;
  pending: boolean;
  result: Settled | null;
  pendingListeners: Set<() => void>;
  doneListeners: Set<(r: Settled) => void>;
}

const inflight = new Map<string, Entry>();

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('aborted', 'AbortError'));
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException('aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function run(id: number, target: PeaksTarget, entry: Entry): Promise<Settled> {
  const { signal } = entry.controller;
  for (;;) {
    const res = await getPeaks(id, target, signal);
    if (res.status === 'unsupported' || res.status === 'failed') return { status: res.status };
    if (res.status === 'ready' && res.name) {
      const buf = await getPeaksFile(id, res.name, signal);
      const base = decodePeaks(buf);
      return {
        status: 'ready',
        levels: buildPeakLevels(base),
        duration: (base.data.length / 2) * base.bucketSec
      };
    }
    entry.pending = true;
    entry.pendingListeners.forEach((l) => l());
    await sleep(Math.max(MIN_RETRY_MS, res.retryAfterMs ?? DEFAULT_RETRY_MS), signal);
  }
}

function acquire(
  key: string,
  id: number,
  target: PeaksTarget,
  onPending: () => void,
  onDone: (r: Settled) => void
): () => void {
  let entry = inflight.get(key);
  if (!entry) {
    const created: Entry = {
      controller: new AbortController(),
      refs: 0,
      pending: false,
      result: null,
      pendingListeners: new Set(),
      doneListeners: new Set()
    };
    entry = created;
    inflight.set(key, created);
    run(id, target, created)
      .catch((e: unknown): Settled => {
        if (!(e instanceof DOMException && e.name === 'AbortError'))
          logger.warn('useWaveformPeaks', '波形の取得に失敗', { id, err: String(e) });
        return { status: 'failed' };
      })
      .then((r) => {
        if (created.controller.signal.aborted) return;
        created.result = r;
        if (inflight.get(key) === created) inflight.delete(key);
        created.doneListeners.forEach((l) => l(r));
      });
  }
  entry.refs++;
  entry.pendingListeners.add(onPending);
  entry.doneListeners.add(onDone);
  if (entry.pending) onPending();
  const e = entry;
  return () => {
    e.pendingListeners.delete(onPending);
    e.doneListeners.delete(onDone);
    e.refs--;
    if (e.refs === 0) {
      e.controller.abort();
      if (inflight.get(key) === e) inflight.delete(key);
    }
  };
}

/** テスト専用: 進行中の取得をすべて中止して捨てる */
export function resetWaveformPeaksForTest(): void {
  inflight.forEach((e) => e.controller.abort());
  inflight.clear();
}

export function useWaveformPeaks(
  contentId: number,
  fileIndex = 0,
  audioIndex = 0
): WaveformPeaksState {
  const key = `${contentId}:${fileIndex}:${audioIndex}`;
  const [state, setState] = useState<{ key: string; value: WaveformPeaksState } | null>(null);

  useEffect(() => {
    // 購読の通知（非同期）からだけ state を更新する
    return acquire(
      key,
      contentId,
      { fileIndex, audioIndex },
      () => setState({ key, value: { status: 'pending' } }),
      (value) => setState({ key, value })
    );
  }, [key, contentId, fileIndex, audioIndex]);

  return useMemo(
    () => (state && state.key === key ? state.value : { status: 'loading' }),
    [state, key]
  );
}
