import type { PeaksResponse } from '../../types/waveform';
import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';

/** 波形 peaks の対象（fileIndex / audioIndex は 0 起点。省略は 0 と同じ） */
export interface PeaksTarget {
  fileIndex?: number;
  audioIndex?: number;
}

/** 窓の指定。start / end は秒、n は区間数 */
export interface PeaksWindowQuery extends PeaksTarget {
  start: number;
  end: number;
  n: number;
}

function targetQuery(t: PeaksTarget): URLSearchParams {
  const q = new URLSearchParams();
  if (t.fileIndex) q.set('fileIndex', String(t.fileIndex));
  if (t.audioIndex) q.set('audioIndex', String(t.audioIndex));
  return q;
}

/** 全体の peaks の生成状態を取る（pending なら生成を始めさせる）。signal で取り消せる */
export async function getPeaks(
  id: number,
  target: PeaksTarget,
  signal?: AbortSignal
): Promise<PeaksResponse> {
  const q = targetQuery(target).toString();
  const r = await apiFetch(`${API_BASE}/contents/${id}/peaks${q ? `?${q}` : ''}`, { signal });
  if (!r.ok) throw new Error('波形の取得に失敗しました');
  return r.json();
}

/** 生成済みの全体 peaks（.peaks バイナリ） */
export async function getPeaksFile(
  id: number,
  name: string,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const r = await apiFetch(
    `${API_BASE}/contents/${id}/peaks/file?name=${encodeURIComponent(name)}`,
    {
      signal
    }
  );
  if (!r.ok) throw new Error('波形ファイルの取得に失敗しました');
  return r.arrayBuffer();
}

/** 表示範囲だけの細かい peaks（.peaks バイナリ。startSec は呼び出し側で start に差し替える） */
export async function getPeaksWindow(
  id: number,
  query: PeaksWindowQuery,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const q = targetQuery(query);
  q.set('start', String(query.start));
  q.set('end', String(query.end));
  q.set('n', String(query.n));
  const r = await apiFetch(`${API_BASE}/contents/${id}/peaks/window?${q}`, { signal });
  if (!r.ok) throw new Error('波形の窓の取得に失敗しました');
  return r.arrayBuffer();
}

export interface ExactFrameQuery {
  fileIndex?: number;
  /** ミリ秒 */
  tMs: number;
  /** at = その時刻を含むコマ / before = その直前のコマ */
  side: 'at' | 'before';
  /** キャッシュ破棄用の版（作品の updatedAt 等）。無ければ付けない */
  v?: string | number;
}

/** 指定時刻のコマ（JPEG）の URL。<img src> にそのまま使う */
export function getExactFrameUrl(id: number, q: ExactFrameQuery): string {
  const p = new URLSearchParams();
  p.set('fileIndex', String(q.fileIndex ?? 0));
  p.set('t', String(Math.round(q.tMs)));
  p.set('side', q.side);
  if (q.v != null) p.set('v', String(q.v));
  return `${API_BASE}/contents/${id}/video/frame/exact?${p}`;
}

export interface LoopSeamQuery {
  fileIndex: number;
  audioIndex?: number;
  /** 区間の始点・終点（ミリ秒） */
  aMs: number;
  bMs: number;
}

/** 継ぎ目の試聴音声（B の 1 秒前〜B と A〜A+1 秒をつないだ WAV）の URL。new Audio(url) にそのまま使う */
export function getLoopSeamUrl(id: number, q: LoopSeamQuery): string {
  const p = new URLSearchParams();
  p.set('fileIndex', String(q.fileIndex));
  if (q.audioIndex != null) p.set('audioIndex', String(q.audioIndex));
  p.set('a', String(Math.round(q.aMs)));
  p.set('b', String(Math.round(q.bMs)));
  return `${API_BASE}/contents/${id}/loop-seam?${p}`;
}
