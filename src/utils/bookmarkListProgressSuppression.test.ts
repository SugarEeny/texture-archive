import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from '@testing-library/react';
import { isProgressWriteSuppressed } from './bookmarkListProgressSuppression';
import {
  endPlayback,
  resetBookmarkListPlaybackForTest,
  startPlayback
} from './bookmarkListPlaybackStore';
import {
  ensureBookmarkListPlaybackSettingLoaded,
  resetBookmarkListPlaybackSettingForTest
} from './bookmarkListPlaybackSettingStore';
import { DEFAULT_PLAYBACK_ADVANCE, type PlaybackStep } from './bookmarkListPlayback';

vi.mock('../services/api', () => ({
  api: { getBookmarkListPlaybackSetting: vi.fn(), putBookmarkListPlaybackSetting: vi.fn() }
}));
const { api } = await import('../services/api');

const step: PlaybackStep = {
  bookmarkId: 1,
  contentId: 1,
  kind: 'image',
  marker: 'page',
  fileIndex: 0,
  startMs: 1,
  endMs: null,
  url: '/contents/1/view',
  title: 't',
  positionLabel: ''
};

async function load(keepProgress: boolean | null) {
  if (keepProgress === null) return;
  vi.mocked(api.getBookmarkListPlaybackSetting).mockResolvedValue({
    ...DEFAULT_PLAYBACK_ADVANCE,
    keepProgress
  });
  await act(async () => {
    await ensureBookmarkListPlaybackSettingLoaded();
  });
}
const begin = () =>
  act(() => {
    startPlayback({ listId: 1, listName: 'L', filter: 'all', steps: [step] });
  });

describe('isProgressWriteSuppressed', () => {
  beforeEach(() => {
    resetBookmarkListPlaybackForTest();
    resetBookmarkListPlaybackSettingForTest();
  });

  it('連続再生していなければ、設定が false でも抑止しない', async () => {
    await load(false);
    expect(isProgressWriteSuppressed()).toBe(false);
  });

  it('連続再生中で keepProgress=false なら抑止する', async () => {
    await load(false);
    begin();
    expect(isProgressWriteSuppressed()).toBe(true);
  });

  it('連続再生中でも keepProgress=true なら抑止しない', async () => {
    await load(true);
    begin();
    expect(isProgressWriteSuppressed()).toBe(false);
  });

  it('設定が未取得なら抑止しない（既定は残す）', async () => {
    await load(null);
    begin();
    expect(isProgressWriteSuppressed()).toBe(false);
  });

  it('連続再生を終えれば抑止は解ける', async () => {
    await load(false);
    begin();
    act(() => endPlayback());
    expect(isProgressWriteSuppressed()).toBe(false);
  });
});
