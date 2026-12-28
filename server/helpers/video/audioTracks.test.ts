// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { FfprobeStream } from 'fluent-ffmpeg';
import { collectAudioTracks, defaultAudioTrackIndex, resolveAudioTrack } from './audioTracks';

function videoStream(overrides: Partial<FfprobeStream> = {}): FfprobeStream {
  return { index: 0, codec_type: 'video', codec_name: 'h264', ...overrides } as FfprobeStream;
}

function audioStream(overrides: Partial<FfprobeStream> = {}): FfprobeStream {
  return {
    index: 1,
    codec_type: 'audio',
    codec_name: 'aac',
    channels: 2,
    ...overrides
  } as FfprobeStream;
}

function subtitleStream(overrides: Partial<FfprobeStream> = {}): FfprobeStream {
  return {
    index: 2,
    codec_type: 'subtitle',
    codec_name: 'mov_text',
    ...overrides
  } as FfprobeStream;
}

describe('collectAudioTracks', () => {
  it('音声ストリームだけを 0 始まりの相対 index で列挙する（映像・字幕は飛ばす）', () => {
    const streams = [
      videoStream(),
      audioStream({ index: 1 }),
      subtitleStream(),
      audioStream({ index: 3 })
    ];
    const tracks = collectAudioTracks(streams);
    expect(tracks.map((t) => t.index)).toEqual([0, 1]);
  });

  it('language / title / channels / codec を tags と各フィールドから拾う', () => {
    const streams = [
      videoStream(),
      audioStream({
        codec_name: 'AAC',
        channels: 6,
        tags: { language: 'jpn', title: '日本語' }
      } as Partial<FfprobeStream>)
    ];
    const [track] = collectAudioTracks(streams);
    expect(track).toMatchObject({
      language: 'jpn',
      title: '日本語',
      channels: 6,
      codec: 'aac'
    });
  });

  it('tags が無いストリームは language / title を null にする', () => {
    const streams = [audioStream()];
    const [track] = collectAudioTracks(streams);
    expect(track.language).toBeNull();
    expect(track.title).toBeNull();
  });

  it('disposition.default が 1 のトラックだけ isDefault が true になる', () => {
    const streams = [
      audioStream({ disposition: { default: 0 } } as Partial<FfprobeStream>),
      audioStream({ index: 2, disposition: { default: 1 } } as Partial<FfprobeStream>)
    ];
    const tracks = collectAudioTracks(streams);
    expect(tracks.map((t) => t.isDefault)).toEqual([false, true]);
  });

  it('音声が 1 本も無ければ空配列を返す', () => {
    expect(collectAudioTracks([videoStream(), subtitleStream()])).toEqual([]);
  });

  it('streams が undefined でも空配列を返す（probe 失敗の縮退）', () => {
    expect(collectAudioTracks(undefined)).toEqual([]);
  });
});

describe('collectAudioTracks（トラック名）', () => {
  it('title があれば handler_name より優先する', () => {
    const streams = [
      audioStream({
        tags: { title: '声あり', handler_name: 'SoundHandler' }
      } as Partial<FfprobeStream>)
    ];
    expect(collectAudioTracks(streams)[0].title).toBe('声あり');
  });

  it('title が無ければ handler_name をトラック名にする（mp4 は title を保存しない）', () => {
    const streams = [audioStream({ tags: { handler_name: '声なし' } } as Partial<FfprobeStream>)];
    expect(collectAudioTracks(streams)[0].title).toBe('声なし');
  });

  it('大文字キーの HANDLER_NAME も拾う（mkv）', () => {
    const streams = [audioStream({ tags: { HANDLER_NAME: '解説' } } as Partial<FfprobeStream>)];
    expect(collectAudioTracks(streams)[0].title).toBe('解説');
  });

  it('ffmpeg 既定の SoundHandler など汎用の handler_name は無視して null にする', () => {
    const streams = [
      audioStream({ tags: { handler_name: 'SoundHandler' } } as Partial<FfprobeStream>)
    ];
    expect(collectAudioTracks(streams)[0].title).toBeNull();
  });

  it('汎用名の判定は大文字小文字を区別しない', () => {
    const lower = collectAudioTracks([
      audioStream({ tags: { handler_name: 'soundhandler' } } as Partial<FfprobeStream>)
    ]);
    expect(lower[0].title).toBeNull();
    const upper = collectAudioTracks([
      audioStream({ tags: { handler_name: 'CORE MEDIA AUDIO' } } as Partial<FfprobeStream>)
    ]);
    expect(upper[0].title).toBeNull();
  });

  it('「ISO Media file produced by Google Inc.」で始まる handler_name は無視する', () => {
    const streams = [
      audioStream({
        tags: { handler_name: 'ISO Media file produced by Google Inc. Created on: ...' }
      } as Partial<FfprobeStream>)
    ];
    expect(collectAudioTracks(streams)[0].title).toBeNull();
  });

  it('前後の空白は落とし、空白だけの title / handler_name は無いものとして扱う', () => {
    const trimmed = collectAudioTracks([
      audioStream({ tags: { title: '  声あり  ' } } as Partial<FfprobeStream>)
    ]);
    expect(trimmed[0].title).toBe('声あり');

    const blankTitle = collectAudioTracks([
      audioStream({ tags: { title: '   ', handler_name: '声なし' } } as Partial<FfprobeStream>)
    ]);
    expect(blankTitle[0].title).toBe('声なし');

    const blankBoth = collectAudioTracks([
      audioStream({ tags: { title: '   ', handler_name: '   ' } } as Partial<FfprobeStream>)
    ]);
    expect(blankBoth[0].title).toBeNull();
  });
});

describe('defaultAudioTrackIndex', () => {
  it('disposition.default が立っている最初の音声の相対 index を返す', () => {
    const tracks = collectAudioTracks([
      audioStream({ disposition: { default: 0 } } as Partial<FfprobeStream>),
      audioStream({ index: 2, disposition: { default: 1 } } as Partial<FfprobeStream>)
    ]);
    expect(defaultAudioTrackIndex(tracks)).toBe(1);
  });

  it('default がどれにも立っていなければ 0 を返す', () => {
    const tracks = collectAudioTracks([
      audioStream({ disposition: { default: 0 } } as Partial<FfprobeStream>),
      audioStream({ index: 2, disposition: { default: 0 } } as Partial<FfprobeStream>)
    ]);
    expect(defaultAudioTrackIndex(tracks)).toBe(0);
  });

  it('音声が無ければ null を返す', () => {
    expect(defaultAudioTrackIndex([])).toBeNull();
  });
});

describe('resolveAudioTrack', () => {
  const tracks = collectAudioTracks([
    audioStream({ disposition: { default: 0 } } as Partial<FfprobeStream>),
    audioStream({ index: 2, disposition: { default: 1 } } as Partial<FfprobeStream>)
  ]);

  it('範囲内の要求はそのまま採用する', () => {
    expect(resolveAudioTrack(tracks, 0)).toBe(0);
  });

  it('範囲外の要求は既定トラックへ丸める', () => {
    expect(resolveAudioTrack(tracks, 99)).toBe(1);
  });

  it('未指定（null）は既定トラックを返す', () => {
    expect(resolveAudioTrack(tracks, null)).toBe(1);
  });

  it('音声が無ければ要求に関わらず null を返す', () => {
    expect(resolveAudioTrack([], 0)).toBeNull();
  });
});
