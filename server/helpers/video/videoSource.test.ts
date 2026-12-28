// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { detectContainer, videoMimeType } from './videoSource';

describe('detectContainer', () => {
  it('拡張子を小文字・ドット無しで返す', () => {
    expect(detectContainer('movie.MP4')).toBe('mp4');
    expect(detectContainer('/a/b/clip.mkv')).toBe('mkv');
    expect(detectContainer('v.webm')).toBe('webm');
  });
  it('拡張子なしは空文字', () => {
    expect(detectContainer('noext')).toBe('');
  });
});

describe('videoMimeType', () => {
  it('既知コンテナの MIME を返す', () => {
    expect(videoMimeType('a.mp4')).toBe('video/mp4');
    expect(videoMimeType('a.webm')).toBe('video/webm');
    expect(videoMimeType('a.mkv')).toBe('video/x-matroska');
    expect(videoMimeType('a.mov')).toBe('video/quicktime');
  });
  it('未知コンテナは octet-stream', () => {
    expect(videoMimeType('a.xyz')).toBe('application/octet-stream');
  });
});
