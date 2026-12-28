export type VideoQuality = 'original' | '1080p' | '720p' | '480p' | '360p';

/** 音量の維持範囲（設定画面で選択） */
export type VideoVolumeScope = 'memory' | 'session' | 'local';

/**
 * viewer離脱時（PiP未使用時）の挙動（設定画面で選択）。
 * stop = 停止して閉じる / pip = 自動で PiP / audio = 映像を出さず音声のみで続ける
 */
export type VideoViewerLeaveBehavior = 'stop' | 'pip' | 'audio';

export type VideoOutputCodec = 'h264' | 'hevc' | 'av1';

/** 動画ファイルの音声トラック 1 本。サーバ /playback の audioTracks の要素。 */
export interface VideoAudioTrack {
  /** 音声ストリーム内の 0 始まり相対 index（サーバが ffmpeg の -map 0:a:N に渡す値） */
  index: number;
  /** ISO 言語タグ（jpn / eng / und 等）。無ければ null */
  language: string | null;
  title: string | null;
  channels: number | null;
  codec: string | null;
  isDefault: boolean;
}

/** 動画設定（サーバ保存。GET/PUT /settings/video） */
export interface VideoSettings {
  preferredCodec: VideoOutputCodec;
}

/** サーバ能力（GET /server-info）。コーデック選択肢の活殺に使う */
export interface ServerInfo {
  videoCodecs: { h264: boolean; hevc: boolean; av1: boolean };
  hwAccel: string[];
}

/** サーバの動画再生記述子（GET /contents/:id/video/playback の応答） */
export interface VideoPlaybackDescriptor {
  /** direct = MP4 Range 直再生 / hls = オンデマンド HLS */
  mode: 'direct' | 'hls';
  /** 再生 URL（direct は MP4、hls は master.m3u8） */
  url: string;
  codec: VideoOutputCodec | null;
  height: number | null;
  durationMs: number | null;
  fps: number | null;
  qualities: VideoQuality[];
  /** 音声トラック一覧（無音声ファイルは空配列） */
  audioTracks: VideoAudioTrack[];
  /** サーバが実際に採用した音声トラックの相対 index。音声なしは null */
  audioTrack: number | null;
}

/**
 * 区間クリップ（A-B 区間リピート用に原画質のまま A-B だけを切り出した mp4）の生成状態。
 * ready = 再生可能 / pending = 生成中（ポーリング） / failed = 生成失敗 /
 * unsupported = 対象外の窓（短すぎ・長すぎ等）
 */
export type VideoClipStatus = 'ready' | 'pending' | 'failed' | 'unsupported';

/** 区間クリップの断片 1 つ（fMP4 の moof+mdat）。範囲（offset/size）はサーバー内部で持ち、返さない */
export interface VideoClipPartInfo {
  /** 断片の開始時刻（秒。クリップ内の 0 始まり。映像トラックの tfdt 由来） */
  startSec: number;
}

/**
 * GET /contents/:id/video/clip の応答（server/routes/videoClip.ts が組み立てる。サーバーもこの型を import する）。
 * 窓を決めるのはサーバーのみで、startMs/endMs は A/B をコマ境界へ合わせた後の実値。
 * ready のときだけ periodSec / mime / parts が付く。unsupported のときは fileName/startMs/endMs が欠ける。
 */
export interface VideoClipResponse {
  status: VideoClipStatus;
  fileName?: string;
  startMs?: number;
  endMs?: number;
  /** クリップの周期（秒）。MSE で追記を繰り返すときの timestampOffset の刻み */
  periodSec?: number;
  /** MSE の addSourceBuffer に渡す `video/mp4; codecs="..."` */
  mime?: string;
  parts?: VideoClipPartInfo[];
  /** status === 'pending' のときだけ付く、次回ポーリングまでの推奨間隔(ms) */
  retryAfterMs?: number;
}

/**
 * フロントが実際に再生に使う、解決済みの区間クリップ（ready 応答 + どの作品のものか）。
 * 断片の URL は `api.getVideoClipFileUrl(contentId, fileName, part)` で作る。
 * useVideoClipSource の `clip` / useVideoLoopClip の `readyClip` の型。
 */
export interface VideoClip {
  contentId: number;
  fileName: string;
  startMs: number;
  endMs: number;
  periodSec: number;
  mime: string;
  parts: VideoClipPartInfo[];
}

/**
 * MSE の継ぎ目なし区間ループの再生記述子。direct / hls の VideoPlaybackDescriptor とは
 * `mode` で判別する（url は持たず、断片の URL は clip から api.getVideoClipFileUrl で作る）。
 * このときの video.currentTime は 0 始まりの media 時刻で、周回ごとに伸び続ける。
 */
export type VideoMseLoopDescriptor = Omit<VideoPlaybackDescriptor, 'mode' | 'url'> & {
  mode: 'mse-loop';
  clip: VideoClip;
};

/** useVideoPlayback が接続できる再生ソース */
export type VideoPlaybackSource = VideoPlaybackDescriptor | VideoMseLoopDescriptor;
