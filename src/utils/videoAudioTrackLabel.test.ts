import { describe, it, expect } from 'vitest';
import {
  videoAudioLanguageName,
  videoAudioChannelLabel,
  videoAudioTrackLabel,
  videoAudioTrackLabels
} from './videoAudioTrackLabel';
import type { VideoAudioTrack } from '../types/video';

describe('videoAudioLanguageName', () => {
  it('jpn は「日本語」、eng は「英語」になる', () => {
    expect(videoAudioLanguageName('jpn')).toBe('日本語');
    expect(videoAudioLanguageName('eng')).toBe('英語');
  });

  it('2 文字コード（ja / en）も解決する', () => {
    expect(videoAudioLanguageName('ja')).toBe('日本語');
    expect(videoAudioLanguageName('en')).toBe('英語');
  });

  it('und は null を返す（Intl は root を返すため素通しにしない）', () => {
    expect(videoAudioLanguageName('und')).toBeNull();
    expect(videoAudioLanguageName('UND')).toBeNull();
  });

  it('null / 空文字は null を返す', () => {
    expect(videoAudioLanguageName(null)).toBeNull();
    expect(videoAudioLanguageName('')).toBeNull();
  });

  it('解決できない private-use タグ（qaa）は null を返す', () => {
    expect(videoAudioLanguageName('qaa')).toBeNull();
  });

  it('構造的に不正なタグ（!!）でも例外を投げず null を返す', () => {
    expect(() => videoAudioLanguageName('!!')).not.toThrow();
    expect(videoAudioLanguageName('!!')).toBeNull();
  });
});

describe('videoAudioChannelLabel', () => {
  it('1 はモノラル / 2 はステレオ / 6 は 5.1ch / 8 は 7.1ch', () => {
    expect(videoAudioChannelLabel(1)).toBe('モノラル');
    expect(videoAudioChannelLabel(2)).toBe('ステレオ');
    expect(videoAudioChannelLabel(6)).toBe('5.1ch');
    expect(videoAudioChannelLabel(8)).toBe('7.1ch');
  });

  it('その他は「3ch」のように数字 + ch', () => {
    expect(videoAudioChannelLabel(3)).toBe('3ch');
  });

  it('null は null', () => {
    expect(videoAudioChannelLabel(null)).toBeNull();
  });

  // ffprobe はチャンネル数が分からないストリームを 0 で返すことがある。「0ch」と出さない
  it('0 以下は null', () => {
    expect(videoAudioChannelLabel(0)).toBeNull();
    expect(videoAudioChannelLabel(-1)).toBeNull();
  });
});

describe('videoAudioTrackLabel', () => {
  const baseTrack: VideoAudioTrack = {
    index: 1,
    language: null,
    title: null,
    channels: null,
    codec: null,
    isDefault: false
  };

  it('言語とタイトルがあれば「日本語 · コメンタリー」', () => {
    const track: VideoAudioTrack = { ...baseTrack, language: 'jpn', title: 'コメンタリー' };
    expect(videoAudioTrackLabel(track)).toBe('日本語 · コメンタリー');
  });

  it('言語だけなら「日本語」', () => {
    const track: VideoAudioTrack = { ...baseTrack, language: 'jpn' };
    expect(videoAudioTrackLabel(track)).toBe('日本語');
  });

  it('タイトルだけなら「コメンタリー」', () => {
    const track: VideoAudioTrack = { ...baseTrack, title: 'コメンタリー' };
    expect(videoAudioTrackLabel(track)).toBe('コメンタリー');
  });

  it('どちらも無ければ「トラック 2」（index=1 → 2）', () => {
    expect(videoAudioTrackLabel(baseTrack)).toBe('トラック 2');
  });

  it('title が空白だけなら無いものとして扱う', () => {
    const track: VideoAudioTrack = { ...baseTrack, title: '   ' };
    expect(videoAudioTrackLabel(track)).toBe('トラック 2');
  });
});

// 言語違いだけでなく「声あり / 声なし」のように同じ言語のトラックが並ぶ作品がある。
// トラック名がどこにも入っていないと同じラベルが並び、選び分けられなくなる
describe('videoAudioTrackLabels', () => {
  const track = (index: number, overrides: Partial<VideoAudioTrack> = {}): VideoAudioTrack => ({
    index,
    language: null,
    title: null,
    channels: null,
    codec: null,
    isDefault: false,
    ...overrides
  });

  it('ラベルが重複しなければ videoAudioTrackLabel と同じものを返す', () => {
    const tracks = [track(0, { language: 'jpn' }), track(1, { language: 'eng' })];
    expect(videoAudioTrackLabels(tracks)).toEqual(['日本語', '英語']);
  });

  it('同じラベルが並んだら、重複したものにだけトラック番号を付ける', () => {
    const tracks = [track(0, { language: 'jpn' }), track(1, { language: 'jpn' })];
    expect(videoAudioTrackLabels(tracks)).toEqual(['日本語 1', '日本語 2']);
  });

  it('タイトルで見分けられるなら番号を付けない', () => {
    const tracks = [
      track(0, { language: 'jpn', title: '声あり' }),
      track(1, { language: 'jpn', title: '声なし' })
    ];
    expect(videoAudioTrackLabels(tracks)).toEqual(['日本語 · 声あり', '日本語 · 声なし']);
  });

  // 番号は「同じラベルの中での順番」ではなくトラックの位置。「トラック N」と数え方を揃える
  it('番号はトラックの位置（index + 1）で、重複していないラベルには付けない', () => {
    const tracks = [
      track(0, { language: 'jpn' }),
      track(1, { language: 'eng' }),
      track(2, { language: 'jpn' })
    ];
    expect(videoAudioTrackLabels(tracks)).toEqual(['日本語 1', '英語', '日本語 3']);
  });

  it('言語もタイトルも無いトラックは元から「トラック N」で一意なので、そのまま返す', () => {
    expect(videoAudioTrackLabels([track(0), track(1)])).toEqual(['トラック 1', 'トラック 2']);
  });

  it('空配列は空配列', () => {
    expect(videoAudioTrackLabels([])).toEqual([]);
  });
});
