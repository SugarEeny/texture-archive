/**
 * 責務: 音楽プレイヤーの音量（volume / muted）の永続化と維持スコープ管理。
 *       スコープは memory（モジュール変数）/ session（sessionStorage）/ local（localStorage）。
 * 利用元: PersistentAudioProvider（useVideoController への注入）/ useAudioVolumeScope（設定画面）
 * 依存: localStorage / sessionStorage
 * 注意: 動画側 videoVolumeStore とはキーを分離（ta:audio:*）。
 *       既定スコープは動画の 'session' とは異なり 'local'（音声音量は元々常に localStorage に
 *       保存されブラウザを閉じても維持される挙動だったため、動画と同じ既定にすると
 *       既存ユーザーの音量設定が消える regression になる）。
 *       private モード等の Storage 例外は try/catch で既定値にフォールバック。
 */
import type { MediaControllerPersistence } from './useVideoController';

export type AudioVolumeScope = 'memory' | 'session' | 'local';

export const SCOPE_KEY = 'ta:audio:volumeScope';
const VOLUME_KEY = 'ta:audio:volume';
const MUTED_KEY = 'ta:audio:muted';

const SCOPES: AudioVolumeScope[] = ['memory', 'session', 'local'];
const DEFAULT_VOLUME = { volume: 1, muted: false };

interface VolumeState {
  volume: number;
  muted: boolean;
}

let memoryState: VolumeState = { ...DEFAULT_VOLUME };

// --- scope ---

export function readScope(): AudioVolumeScope {
  try {
    const s = localStorage.getItem(SCOPE_KEY);
    return s && (SCOPES as string[]).includes(s) ? (s as AudioVolumeScope) : 'local';
  } catch {
    return 'local';
  }
}

export function writeScope(scope: AudioVolumeScope): void {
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

export function loadAudioVolume(): VolumeState {
  const scope = readScope();
  if (scope === 'memory') {
    return { ...memoryState };
  }
  const storage = scope === 'local' ? localStorage : sessionStorage;
  try {
    const rawVol = storage.getItem(VOLUME_KEY);
    const rawMuted = storage.getItem(MUTED_KEY);
    const volume = rawVol !== null ? clamp(parseFloat(rawVol)) : DEFAULT_VOLUME.volume;
    return { volume, muted: rawMuted === 'true' };
  } catch {
    return { ...DEFAULT_VOLUME };
  }
}

export function saveAudioVolume(state: VolumeState): void {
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

/** useVideoController へ注入する音声用永続化（モジュール定数 = 安定参照） */
export const AUDIO_PERSISTENCE: MediaControllerPersistence = {
  loadVolume: loadAudioVolume,
  saveVolume: saveAudioVolume,
  loadRate: () => 1
};
