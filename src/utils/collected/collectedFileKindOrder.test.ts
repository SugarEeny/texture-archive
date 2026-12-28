import { describe, it, expect } from 'vitest';
import { COLLECTED_FILE_KIND_LIMITS } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { DEFAULT_MAIN_KIND_ORDER, moveKind, normalizeKindOrder } from './collectedFileKindOrder';

describe('DEFAULT_MAIN_KIND_ORDER', () => {
  it('画像 > 動画 > 音声 > 本文 > その他（ユーザー決定の初期値）で、全 kind を 1 回ずつ含む', () => {
    expect(DEFAULT_MAIN_KIND_ORDER).toEqual(['images', 'video', 'audio', 'text', 'other']);
    expect([...DEFAULT_MAIN_KIND_ORDER].sort()).toEqual(
      Object.keys(COLLECTED_FILE_KIND_LIMITS).sort()
    );
  });
});

describe('normalizeKindOrder', () => {
  it('そろった順はそのまま', () => {
    expect(normalizeKindOrder(['other', 'text', 'audio', 'video', 'images'])).toEqual([
      'other',
      'text',
      'audio',
      'video',
      'images'
    ]);
  });

  it('重複と未知の kind を落とし、欠けた kind を既定の順で後ろに足す', () => {
    expect(normalizeKindOrder(['audio', 'audio', 'movie', 'images'])).toEqual([
      'audio',
      'images',
      'video',
      'text',
      'other'
    ]);
  });

  it('空・undefined なら既定の順（新しい配列を返す）', () => {
    expect(normalizeKindOrder([])).toEqual(DEFAULT_MAIN_KIND_ORDER);
    const result = normalizeKindOrder(undefined);
    expect(result).toEqual(DEFAULT_MAIN_KIND_ORDER);
    expect(result).not.toBe(DEFAULT_MAIN_KIND_ORDER);
  });
});

describe('moveKind', () => {
  const order = ['images', 'video', 'audio', 'text', 'other'] as const;

  it('上へ・下へで隣と入れ替える（元の配列は変えない）', () => {
    expect(moveKind(order, 'audio', 'up')).toEqual(['images', 'audio', 'video', 'text', 'other']);
    expect(moveKind(order, 'audio', 'down')).toEqual(['images', 'video', 'text', 'audio', 'other']);
    expect(order[2]).toBe('audio');
  });

  it('先頭で上・末尾で下・含まれない kind は何もしない', () => {
    expect(moveKind(order, 'images', 'up')).toEqual([...order]);
    expect(moveKind(order, 'other', 'down')).toEqual([...order]);
    expect(moveKind(['images'], 'video', 'up')).toEqual(['images']);
  });
});
