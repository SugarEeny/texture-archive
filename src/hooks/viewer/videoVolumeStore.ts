/**
 * 責務: 動画音量（volume / muted）の読み書きと維持スコープ管理。
 *       スコープは memory（モジュール変数）/ session（sessionStorage）/ local（localStorage）。
 * 利用元: useVideoController（初期適用・volumechange 保存）/ useVideoVolumeScope（設定画面）
 * 依存: localStorage / sessionStorage
 * 注意: private モード等の Storage 例外は try/catch で既定値にフォールバック。
 *       memory スコープは saveVolume 時に常に更新し、スコープ切替後も直近値を参照できる。
 */
import type { VideoVolumeScope } from '../../types/video';

export const SCOPE_KEY = 'ta:video:volumeScope';
const VOLUME_KEY = 'ta:video:volume';
const MUTED_KEY = 'ta:video:muted';

const SCOPES: VideoVolumeScope[] = ['memory', 'session', 'local'];
const DEFAULT_VOLUME = { volume: 1, muted: false };

interface VolumeState {
  volume: number;
  muted: boolean;
}

let memoryState: VolumeState = { ...DEFAULT_VOLUME };

// --- scope ---

export function readScope(): VideoVolumeScope {
  try {
    const s = localStorage.getItem(SCOPE_KEY);
    return s && (SCOPES as string[]).includes(s) ? (s as VideoVolumeScope) : 'session';
  } catch {
    return 'session';
  }
}

export function writeScope(scope: VideoVolumeScope): void {
  try {
    localStorage.setItem(SCOPE_KEY, scope);
  } catch {
    // ignore
  }
}

// --- volume ---

function clamp(v: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
}

export function loadVolume(): VolumeState {
  const scope = readScope();
  if (scope === 'memory') {
    return { ...memoryState };
  }
  const storage = scope === 'local' ? localStorage : sessionStorage;
  try {
    const rawVol = storage.getItem(VOLUME_KEY);
    const rawMuted = storage.getItem(MUTED_KEY);
    const volume = rawVol !== null ? clamp(parseFloat(rawVol)) : DEFAULT_VOLUME.volume;
    const muted = rawMuted === 'true';
    return { volume, muted };
  } catch {
    return { ...DEFAULT_VOLUME };
  }
}

export function saveVolume(state: VolumeState): void {
  const clamped = { volume: clamp(state.volume), muted: Boolean(state.muted) };
  memoryState = { ...clamped };
  const scope = readScope();
  if (scope === 'memory') return;
  const storage = scope === 'local' ? localStorage : sessionStorage;
  try {
    storage.setItem(VOLUME_KEY, String(clamped.volume));
    storage.setItem(MUTED_KEY, String(clamped.muted));
  } catch {
    // ignore
  }
}
