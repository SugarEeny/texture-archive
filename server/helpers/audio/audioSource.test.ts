// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { audioMimeType } from './audioSource';

describe('audioMimeType', () => {
  it.each([
    ['track.mp3', 'audio/mpeg'],
    ['track.flac', 'audio/flac'],
    ['track.wav', 'audio/wav'],
    ['track.m4a', 'audio/mp4'],
    ['track.aac', 'audio/aac'],
    ['track.ogg', 'audio/ogg'],
    ['track.opus', 'audio/ogg'],
    ['track.wma', 'audio/x-ms-wma']
  ])('%s → %s', (fileName, mime) => {
    expect(audioMimeType(fileName)).toBe(mime);
  });

  it('大文字拡張子も判定できる', () => {
    expect(audioMimeType('TRACK.MP3')).toBe('audio/mpeg');
  });

  it('未知の拡張子は octet-stream', () => {
    expect(audioMimeType('track.xyz')).toBe('application/octet-stream');
  });
});
