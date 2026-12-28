import { describe, it, expect } from 'vitest';
import { countAudioBookmarkEntries, filterAudioBookmarkEntries } from './audioBookmarkFilter';
import { makeBookmarkEntry } from '../../../test-utils/makeBookmarkEntry';

const track = makeBookmarkEntry({ id: 1, isWholeTrack: true });
const point = makeBookmarkEntry({ id: 2, isWholeTrack: false });
const range = makeBookmarkEntry({
  id: 3,
  isRange: true,
  isWholeTrack: false,
  positionEnd: 9000
});
const entries = [track, point, range];

describe('filterAudioBookmarkEntries', () => {
  it('all は全件', () => {
    expect(filterAudioBookmarkEntries(entries, 'all').map((e) => e.id)).toEqual([1, 2, 3]);
  });
  it('track は曲単体だけ', () => {
    expect(filterAudioBookmarkEntries(entries, 'track').map((e) => e.id)).toEqual([1]);
  });
  it('position は点・範囲だけ（順序保持）', () => {
    expect(filterAudioBookmarkEntries(entries, 'position').map((e) => e.id)).toEqual([2, 3]);
  });
});

describe('countAudioBookmarkEntries', () => {
  it('種類ごとの件数を数える', () => {
    expect(countAudioBookmarkEntries(entries)).toEqual({ all: 3, track: 1, position: 2 });
  });
  it('空は全部 0', () => {
    expect(countAudioBookmarkEntries([])).toEqual({ all: 0, track: 0, position: 0 });
  });
});
