import path from 'path';

/** HLS セグメント長（秒）。プレイリスト生成とエンコードで共有 */
export const SEGMENT_SECONDS = 4;

export interface HlsArgsInput {
  inputPath: string;
  /** 開始する仮想セグメント番号（0 は先頭）。>0 はシーク再開 */
  startIndex: number;
  segmentSeconds: number;
  /** `-i` の前に置く引数（encoderStrategy.videoInputArgs の出力）。省略時は無し */
  videoInputArgs?: string[];
  /** 映像エンコード引数（encoderStrategy.buildVideoEncodeArgs の出力） */
  videoEncodeArgs: string[];
  /** セグメント/プレイリスト出力ディレクトリ（絶対パス） */
  outDir: string;
  /** 音声ストリーム内の 0 始まり相対 index（-map 0:a:N の N）。省略時 0 */
  audioTrackIndex?: number;
}

/**
 * オンデマンド HLS（fMP4）トランスコードの ffmpeg 引数を組み立てる純粋関数。
 * - セグメント境界にキーフレームを強制し、-start_number で絶対セグメント番号に揃える
 * - startIndex>0 は -ss 入力シーク + -copyts で絶対タイムスタンプを維持
 * - CPU 抑制はセッション側の SIGSTOP/SIGCONT（先読みバッファ制御）で行う
 */
export function buildHlsArgs(o: HlsArgsInput): string[] {
  const seg = o.segmentSeconds;
  const seek = o.startIndex > 0 ? ['-ss', String(o.startIndex * seg), '-copyts'] : [];
  const audioTrackIndex = o.audioTrackIndex ?? 0;
  return [
    '-y',
    ...seek,
    ...(o.videoInputArgs ?? []),
    '-i',
    o.inputPath,
    // 大文字 V = attached pic（カバーアートの mjpeg）を除く映像ストリームのみを選ぶ。
    // 末尾の ? は該当ストリームが無くても失敗させない指定（実 ffmpeg で実測: 音声なし
    // ファイルや範囲外の N でもエラーにならず映像のみ・無音で出力される）。
    '-map',
    '0:V:0',
    '-map',
    `0:a:${audioTrackIndex}?`,
    ...o.videoEncodeArgs,
    '-c:a',
    'aac',
    '-ac',
    '2',
    '-b:a',
    '128k',
    '-force_key_frames',
    `expr:gte(t,n_forced*${seg})`,
    '-f',
    'hls',
    '-hls_time',
    String(seg),
    '-hls_segment_type',
    'fmp4',
    '-hls_playlist_type',
    'vod',
    '-hls_flags',
    'independent_segments',
    '-hls_fmp4_init_filename',
    'init.mp4',
    '-hls_segment_filename',
    path.join(o.outDir, 'seg_%d.m4s'),
    '-start_number',
    String(o.startIndex),
    path.join(o.outDir, 'index.m3u8')
  ];
}
