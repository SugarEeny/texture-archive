import type {
  VideoClipResponse,
  VideoPlaybackDescriptor,
  VideoQuality,
  VideoSettings
} from '../../types/video';
import { detectClientCodecs } from '../../utils/videoClientCodecs';
import { apiFetch } from '../apiFetch';
import { API_BASE } from './http';

export interface VideoApi {
  getVideoSettings: () => Promise<VideoSettings>;
  putVideoSettings: (settings: VideoSettings) => Promise<VideoSettings>;
  getVideoPlayback: (
    id: number,
    opts?: {
      quality?: VideoQuality;
      fileIndex?: number;
      version?: string;
      audioTrack?: number | null;
    }
  ) => Promise<VideoPlaybackDescriptor>;
  getVideoProgress: (
    id: number,
    fileIndex?: number
  ) => Promise<{ position: number; isFinished: boolean }>;
  putVideoProgress: (
    id: number,
    position: number,
    opts?: { fileIndex?: number; isFinished?: boolean; keepalive?: boolean }
  ) => Promise<{ position: number; isFinished: boolean }>;
  /** A-B 区間クリップの生成要求/状態取得。窓の決め方はサーバー専権（応答をそのまま使う） */
  getVideoClip: (
    id: number,
    opts: { fileIndex?: number; startMs: number; endMs: number; audioTrackIndex?: number }
  ) => Promise<VideoClipResponse>;
  /** 生成済みクリップの再生 URL（Range 対応 mp4） */
  /** part 省略は単一ファイル全体（C11 まで残す）。'init' は初期化部、数値は断片番号 */
  getVideoClipFileUrl: (id: number, fileName: string, part: 'init' | number) => string;
}

export const videoApi: VideoApi = {
  getVideoSettings: async () => {
    const r = await apiFetch(`${API_BASE}/settings/video`);
    if (!r.ok) throw new Error('動画設定の取得に失敗しました');
    return r.json();
  },

  putVideoSettings: async (settings) => {
    const r = await apiFetch(`${API_BASE}/settings/video`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error || '動画設定の更新に失敗しました');
    }
    return r.json();
  },

  getVideoPlayback: async (id, opts) => {
    const q = new URLSearchParams();
    if (opts?.quality) q.set('q', opts.quality);
    if (opts?.fileIndex) q.set('fileIndex', String(opts.fileIndex));
    const caps = detectClientCodecs();
    if (caps.hevc) q.set('hevc', '1');
    if (caps.av1) q.set('av1', '1');
    if (opts?.version) {
      const ms = Date.parse(opts.version);
      q.set('v', Number.isNaN(ms) ? opts.version : String(ms));
    }
    if (typeof opts?.audioTrack === 'number') q.set('a', String(opts.audioTrack));
    const r = await apiFetch(`${API_BASE}/contents/${id}/video/playback?${q}`);
    if (!r.ok) throw new Error('動画再生情報の取得に失敗しました');
    return r.json();
  },

  getVideoProgress: async (id, fileIndex) => {
    const q = fileIndex ? `?fileIndex=${fileIndex}` : '';
    const r = await apiFetch(`${API_BASE}/contents/${id}/video/progress${q}`);
    if (!r.ok) throw new Error('再生位置の取得に失敗しました');
    return r.json();
  },

  putVideoProgress: async (id, position, opts) => {
    const r = await apiFetch(`${API_BASE}/contents/${id}/video/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        position,
        fileIndex: opts?.fileIndex ?? 0,
        isFinished: opts?.isFinished
      }),
      ...(opts?.keepalive ? { keepalive: true } : {})
    });
    if (!r.ok) throw new Error('再生位置の保存に失敗しました');
    return r.json();
  },

  getVideoClip: async (id, opts) => {
    const q = new URLSearchParams();
    q.set('start', String(opts.startMs));
    q.set('end', String(opts.endMs));
    if (opts.fileIndex) q.set('fileIndex', String(opts.fileIndex));
    if (typeof opts.audioTrackIndex === 'number') q.set('a', String(opts.audioTrackIndex));
    const r = await apiFetch(`${API_BASE}/contents/${id}/video/clip?${q}`);
    if (!r.ok) throw new Error('区間クリップの取得に失敗しました');
    return r.json();
  },

  getVideoClipFileUrl: (id, fileName, part) =>
    `${API_BASE}/contents/${id}/video/clip/file?name=${encodeURIComponent(fileName)}&part=${part}`
};
