// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { decidePlayback, type DecidePlaybackInput } from './decidePlayback';

const allFalse = { h264: true, hevc: false, av1: false };

function base(overrides: Partial<DecidePlaybackInput> = {}): DecidePlaybackInput {
  return {
    sourceContainer: 'mp4',
    sourceVideoCodec: 'h264',
    sourceAudioCodec: 'aac',
    sourceHeight: 1080,
    requestedQuality: 'original',
    clientCodecs: { ...allFalse },
    serverCodecs: { ...allFalse },
    preferredCodec: 'h264',
    ...overrides
  };
}

describe('decidePlayback', () => {
  it('mp4 + h264 + aac + 原画質 → ダイレクト再生', () => {
    expect(decidePlayback(base())).toEqual({ mode: 'direct' });
  });

  it('低画質を要求したら（縮小）→ HLS h264 で目標高さ', () => {
    expect(decidePlayback(base({ requestedQuality: '720p' }))).toEqual({
      mode: 'hls',
      codec: 'h264',
      height: 720
    });
  });

  it('コンテナが mkv（ブラウザ非対応）→ HLS h264・原解像度維持(null)', () => {
    expect(decidePlayback(base({ sourceContainer: 'mkv' }))).toEqual({
      mode: 'hls',
      codec: 'h264',
      height: null
    });
  });

  it('音声が ac3（非対応）→ HLS h264', () => {
    expect(decidePlayback(base({ sourceAudioCodec: 'ac3' }))).toMatchObject({
      mode: 'hls',
      codec: 'h264'
    });
  });

  it('HEVC ソースでクライアント非対応 → HLS h264 に変換', () => {
    expect(decidePlayback(base({ sourceVideoCodec: 'hevc' }))).toMatchObject({
      mode: 'hls',
      codec: 'h264'
    });
  });

  it('HEVC ソースでクライアント対応 → ダイレクト再生', () => {
    expect(
      decidePlayback(
        base({ sourceVideoCodec: 'hevc', clientCodecs: { h264: true, hevc: true, av1: false } })
      )
    ).toEqual({ mode: 'direct' });
  });

  it('h265 表記も hevc として扱う', () => {
    expect(
      decidePlayback(
        base({ sourceVideoCodec: 'h265', clientCodecs: { h264: true, hevc: true, av1: false } })
      )
    ).toEqual({ mode: 'direct' });
  });

  it('優先 hevc・両端対応の変換ケース → HLS hevc', () => {
    expect(
      decidePlayback(
        base({
          sourceContainer: 'mkv',
          preferredCodec: 'hevc',
          serverCodecs: { h264: true, hevc: true, av1: false },
          clientCodecs: { h264: true, hevc: true, av1: false }
        })
      )
    ).toMatchObject({ mode: 'hls', codec: 'hevc' });
  });

  it('優先 hevc でもサーバがエンコード不可 → h264 にフォールバック', () => {
    expect(
      decidePlayback(
        base({
          sourceContainer: 'mkv',
          preferredCodec: 'hevc',
          serverCodecs: { h264: true, hevc: false, av1: false },
          clientCodecs: { h264: true, hevc: true, av1: false }
        })
      )
    ).toMatchObject({ mode: 'hls', codec: 'h264' });
  });

  it('優先 av1 でもクライアントがデコード不可 → h264 にフォールバック', () => {
    expect(
      decidePlayback(
        base({
          sourceContainer: 'mkv',
          preferredCodec: 'av1',
          serverCodecs: { h264: true, hevc: true, av1: true },
          clientCodecs: { h264: true, hevc: true, av1: false }
        })
      )
    ).toMatchObject({ mode: 'hls', codec: 'h264' });
  });

  it('目標高さはソース高さでクランプ（1080p 要求・ソース 720）→ 720', () => {
    expect(
      decidePlayback(base({ sourceContainer: 'mkv', requestedQuality: '1080p', sourceHeight: 720 }))
    ).toMatchObject({ height: 720 });
  });

  it('ソース高さ不明で明示画質要求 → 要求値をそのまま使う', () => {
    expect(
      decidePlayback(base({ sourceContainer: 'mkv', requestedQuality: '480p', sourceHeight: null }))
    ).toMatchObject({ height: 480 });
  });

  it('音声が 1 本のときは従来どおりダイレクト再生になる（新フィールド省略時も同じ）', () => {
    expect(
      decidePlayback(base({ audioTrackCount: 1, defaultAudioTrack: 0, requestedAudioTrack: null }))
    ).toEqual({ mode: 'direct' });
    expect(decidePlayback(base())).toEqual({ mode: 'direct' });
  });

  it('多音声でも「既定が 0 番」かつ「要求が 0（または未指定）」ならダイレクト再生を維持する', () => {
    expect(
      decidePlayback(base({ audioTrackCount: 2, defaultAudioTrack: 0, requestedAudioTrack: null }))
    ).toEqual({ mode: 'direct' });
    expect(
      decidePlayback(base({ audioTrackCount: 2, defaultAudioTrack: 0, requestedAudioTrack: 0 }))
    ).toEqual({ mode: 'direct' });
  });

  it('多音声で既定以外（要求 1）を選んだら HLS へ落ちる', () => {
    expect(
      decidePlayback(base({ audioTrackCount: 2, defaultAudioTrack: 0, requestedAudioTrack: 1 }))
    ).toMatchObject({ mode: 'hls' });
  });

  it('多音声で既定が 1 番のファイルは、既定を選んでいても HLS へ落ちる（ブラウザ差を避ける）', () => {
    expect(
      decidePlayback(base({ audioTrackCount: 2, defaultAudioTrack: 1, requestedAudioTrack: null }))
    ).toMatchObject({ mode: 'hls' });
  });

  it('音声が 0 本なら従来どおりダイレクト再生になる', () => {
    expect(
      decidePlayback(
        base({ audioTrackCount: 0, defaultAudioTrack: null, requestedAudioTrack: null })
      )
    ).toEqual({ mode: 'direct' });
  });
});
