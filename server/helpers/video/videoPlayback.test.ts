// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  parseQuality,
  parseClientCodecs,
  parseAudioTrack,
  availableQualities,
  effectiveQuality
} from './videoPlayback';

describe('parseQuality', () => {
  it('既知の画質はそのまま', () => {
    expect(parseQuality('720p')).toBe('720p');
    expect(parseQuality('original')).toBe('original');
  });
  it('不正・未指定は original', () => {
    expect(parseQuality('4k')).toBe('original');
    expect(parseQuality(undefined)).toBe('original');
    expect(parseQuality(123)).toBe('original');
  });
});

describe('parseClientCodecs', () => {
  it('h264 は常に true、hevc/av1 はヒント次第', () => {
    expect(parseClientCodecs({})).toEqual({ h264: true, hevc: false, av1: false });
    expect(parseClientCodecs({ hevc: '1', av1: 'true' })).toEqual({
      h264: true,
      hevc: true,
      av1: true
    });
  });
});

describe('parseAudioTrack', () => {
  it('非負整数の文字列は数値になる', () => {
    expect(parseAudioTrack('0')).toBe(0);
    expect(parseAudioTrack('2')).toBe(2);
  });
  it('未指定（undefined）は null', () => {
    expect(parseAudioTrack(undefined)).toBeNull();
  });
  it('数字以外を含む値は null', () => {
    expect(parseAudioTrack('abc')).toBeNull();
    expect(parseAudioTrack('1abc')).toBeNull();
    expect(parseAudioTrack('-1')).toBeNull();
    expect(parseAudioTrack('1.5')).toBeNull();
    expect(parseAudioTrack('')).toBeNull();
  });
});

describe('availableQualities', () => {
  it('高さ720 → original + 480/360（原画質と同じ 720p は出さない）', () => {
    expect(availableQualities(720)).toEqual(['original', '480p', '360p']);
  });
  it('高さ1080 → original + 720/480/360（原画質と同じ 1080p は出さない）', () => {
    expect(availableQualities(1080)).toEqual(['original', '720p', '480p', '360p']);
  });
  it('高さ2160 → 全画質', () => {
    expect(availableQualities(2160)).toEqual(['original', '1080p', '720p', '480p', '360p']);
  });
  it('高さ480 → original + 360', () => {
    expect(availableQualities(480)).toEqual(['original', '360p']);
  });
  it('高さ不明 → 全画質', () => {
    expect(availableQualities(null)).toEqual(['original', '1080p', '720p', '480p', '360p']);
  });
});

describe('effectiveQuality', () => {
  it('一覧にある画質はそのまま', () => {
    expect(effectiveQuality('720p', 1080)).toBe('720p');
    expect(effectiveQuality('1080p', 2160)).toBe('1080p');
  });
  it('元の動画と同じ高さの画質は original', () => {
    expect(effectiveQuality('1080p', 1080)).toBe('original');
  });
  it('元の動画より高い画質は original', () => {
    expect(effectiveQuality('1080p', 720)).toBe('original');
  });
  it('高さ不明ならそのまま', () => {
    expect(effectiveQuality('1080p', null)).toBe('1080p');
  });
});
