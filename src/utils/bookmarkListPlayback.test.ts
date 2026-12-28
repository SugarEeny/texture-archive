import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PLAYBACK_ADVANCE,
  advanceRuleOf,
  buildPlaybackSteps,
  nextPreviewLabel,
  playbackProgressLabel,
  shouldHoldQueueAdvance,
  type PlaybackStep
} from './bookmarkListPlayback';
import { buildBookmarkListEntries } from '../components/bookmarkList/bookmarkListEntry';
import {
  createMockBookmarkListDetail,
  createMockBookmarkListItem,
  createMockListContent
} from '../test-utils/mockBookmarkListDetail';

const entries = buildBookmarkListEntries(
  createMockBookmarkListDetail({
    contents: [
      createMockListContent(1, 'manga', '漫画'),
      createMockListContent(3, 'audio', '曲集')
    ],
    files: [],
    items: [
      createMockBookmarkListItem({ bookmarkId: 10, contentId: 1, positionStart: 23 }),
      createMockBookmarkListItem({
        bookmarkId: 12,
        contentId: 3,
        fileIndex: 1,
        positionStart: 5000,
        positionEnd: 65_000
      }),
      createMockBookmarkListItem({ bookmarkId: 15, contentId: 9, unavailable: 'deleted' })
    ]
  })
);

const step = (over: Partial<PlaybackStep>): PlaybackStep => ({
  bookmarkId: 1,
  contentId: 1,
  kind: 'audio',
  marker: 'point',
  fileIndex: 0,
  startMs: 5000,
  endMs: null,
  url: '/x',
  title: '曲集',
  positionLabel: '0:05.00',
  ...over
});

describe('buildPlaybackSteps', () => {
  it('欠番を飛ばし、url と位置を写す', () => {
    const steps = buildPlaybackSteps(entries, 'all');
    expect(steps.map((s) => s.bookmarkId)).toEqual([10, 12]);
    expect(steps[1]).toMatchObject({
      kind: 'audio',
      marker: 'range',
      startMs: 5000,
      endMs: 65_000
    });
    expect(steps[1].url).toBe(entries[1].gotoUrl);
  });

  it('種類で絞る', () => {
    expect(buildPlaybackSteps(entries, 'audio').map((s) => s.bookmarkId)).toEqual([12]);
  });

  it('小説は ?pos の位置へ移る手順になり、範囲でも時間の送りにしない（ページと同じ規則）', () => {
    const novel = buildBookmarkListEntries(
      createMockBookmarkListDetail({
        contents: [createMockListContent(4, 'novel', '小説')],
        files: [],
        items: [
          createMockBookmarkListItem({
            bookmarkId: 20,
            contentId: 4,
            positionStart: 1200,
            positionEnd: 1500,
            chapterTitle: '第3章',
            excerpt: '雨の匂い'
          })
        ]
      })
    );
    const [s] = buildPlaybackSteps(novel, 'document');
    expect(s).toMatchObject({ kind: 'document', url: '/contents/4/view?pos=1200' });
    expect(s.positionLabel).toBe('第3章 ‘雨の匂い’');
    expect(advanceRuleOf(s, DEFAULT_PLAYBACK_ADVANCE)).toEqual({ type: 'manual' });
  });
});

describe('advanceRuleOf', () => {
  const d = DEFAULT_PLAYBACK_ADVANCE;
  it('区間は終端秒、曲単体は track-end', () => {
    expect(advanceRuleOf(step({ marker: 'range', endMs: 65_000 }), d)).toEqual({
      type: 'range-end',
      endSec: 65
    });
    expect(advanceRuleOf(step({ marker: 'track' }), d)).toEqual({ type: 'track-end' });
  });
  it('点は設定で変わる', () => {
    expect(advanceRuleOf(step({}), d)).toEqual({ type: 'manual' });
    expect(advanceRuleOf(step({}), { ...d, point: 'file-end' })).toEqual({ type: 'file-end' });
    expect(advanceRuleOf(step({}), { ...d, point: 'seconds', pointSeconds: 7 })).toEqual({
      type: 'media-seconds',
      atSec: 12
    });
  });
  it('画像・小説は page 設定でタイマー', () => {
    const img = step({ kind: 'image', marker: 'page' });
    expect(advanceRuleOf(img, d)).toEqual({ type: 'manual' });
    expect(advanceRuleOf(img, { ...d, page: 'seconds', pageSeconds: 3 })).toEqual({
      type: 'timer',
      ms: 3000
    });
    expect(
      advanceRuleOf(step({ kind: 'document' }), { ...d, page: 'seconds', pageSeconds: 5 })
    ).toEqual({ type: 'timer', ms: 5000 });
  });
});

describe('帯の文言', () => {
  it('進み具合', () => {
    expect(playbackProgressLabel('all', 2, 5)).toBe('3 / 5');
    expect(playbackProgressLabel('audio', 2, 5)).toBe('音声のみ 3 / 5');
    expect(playbackProgressLabel('audio', 2, 5, true)).toBe('音声のみ 3/5');
  });
  it('次の予告', () => {
    expect(nextPreviewLabel(step({}))).toBe('次：曲集 0:05.00');
    expect(nextPreviewLabel(step({ positionLabel: '' }))).toBe('次：曲集');
    expect(nextPreviewLabel(null)).toBe('最後の項目です');
  });
});

describe('shouldHoldQueueAdvance', () => {
  const v = step({ kind: 'video' });
  const a = step({ kind: 'audio' });
  const img = step({ kind: 'image', marker: 'page' });
  const doc = step({ kind: 'document' });
  it.each([
    ['手順なし', null, null, false, false],
    ['手順なし（keepPlaying）', null, null, true, false],
    ['画像の手順', img, a, false, false],
    ['小説の手順', doc, v, true, false],
    ['音声・止める設定', a, img, false, true],
    ['動画・止める設定・最後', v, null, false, true],
    ['音声・流し続ける・次が動画', a, v, true, true],
    ['動画・流し続ける・次が音声', v, a, true, true],
    ['音声・流し続ける・次が画像', a, img, true, false],
    ['音声・流し続ける・次が小説', a, doc, true, false],
    ['音声・流し続ける・最後', a, null, true, false]
  ] as const)('%s', (_n, s, n, keep, expected) => {
    expect(shouldHoldQueueAdvance(s, n, keep)).toBe(expected);
  });
});
