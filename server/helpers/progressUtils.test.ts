// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  computeProgressPercent,
  computeIsCompleted,
  computePositionPercent
} from './progressUtils';

type ContentFile = { fileIndex: number; length: number | null };
type ProgressRecord = { fileIndex: number; position: number; isFinished: boolean };

describe('computeProgressPercent', () => {
  it('files が空なら null を返す', () => {
    const result = computeProgressPercent([], []);
    expect(result).toBeNull();
  });

  it('progressRecords が空なら 0 を返す', () => {
    const files: ContentFile[] = [{ fileIndex: 0, length: 100000 }];
    const result = computeProgressPercent(files, []);
    expect(result).toBe(0);
  });

  it('全ファイルの isFinished=true なら 100 を返す', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: 100000 },
      { fileIndex: 1, length: 100000 }
    ];
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 0, isFinished: true },
      { fileIndex: 1, position: 0, isFinished: true }
    ];
    const result = computeProgressPercent(files, progress);
    expect(result).toBe(100);
  });

  it('完了ファイル 2 本（各 100000ms）+ 現在ファイル 50000ms/100000ms → 62', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: 100000 },
      { fileIndex: 1, length: 100000 },
      { fileIndex: 2, length: 100000 }
    ];
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 0, isFinished: true },
      { fileIndex: 1, position: 0, isFinished: true },
      { fileIndex: 2, position: 50000, isFinished: false }
    ];
    const result = computeProgressPercent(files, progress);
    expect(result).toBe(83); // (100000 + 100000 + 50000) / 300000 * 100 = 83.33 → 83
  });

  it('未視聴のファイルがある場合、そのファイルの進捗は 0 として計算する', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: 100000 },
      { fileIndex: 1, length: 100000 }
    ];
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 50000, isFinished: false }
      // fileIndex=1 のレコードなし → position=0 として扱う
    ];
    const result = computeProgressPercent(files, progress);
    expect(result).toBe(25); // 50000 / 200000 * 100 = 25
  });

  it('length が null のファイルがある場合は null を返す（計算不能）', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: 100000 },
      { fileIndex: 1, length: null }
    ];
    const progress: ProgressRecord[] = [{ fileIndex: 0, position: 50000, isFinished: false }];
    const result = computeProgressPercent(files, progress);
    expect(result).toBeNull();
  });

  it('image type: fileIndex=0 の position / fileCount * 100 で % を計算する', () => {
    const files: ContentFile[] = Array.from({ length: 20 }, (_, i) => ({
      fileIndex: i,
      length: null
    }));
    const progress: ProgressRecord[] = [{ fileIndex: 0, position: 10, isFinished: false }];
    expect(computeProgressPercent(files, progress, 'image')).toBe(50); // 10/20*100
  });

  it('image type: isFinished=true のレコードがあれば 100 を返す', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: null },
      { fileIndex: 1, length: null }
    ];
    const progress: ProgressRecord[] = [{ fileIndex: 0, position: 0, isFinished: true }];
    expect(computeProgressPercent(files, progress, 'image')).toBe(100);
  });

  it('image type: 全ファイル完了なら 100 を返す', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: null },
      { fileIndex: 1, length: null }
    ];
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 0, isFinished: true },
      { fileIndex: 1, position: 0, isFinished: true }
    ];
    expect(computeProgressPercent(files, progress, 'image')).toBe(100);
  });

  it('image type: 進捗レコードなしなら 0 を返す', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: null },
      { fileIndex: 1, length: null }
    ];
    expect(computeProgressPercent(files, [], 'image')).toBe(0);
  });
});

describe('computePositionPercent', () => {
  it('isFinished=true でも position を使う（実位置で計算）', () => {
    const files: ContentFile[] = [{ fileIndex: 0, length: 120 }];
    const progress: ProgressRecord[] = [{ fileIndex: 0, position: 50, isFinished: true }];
    // isFinished を 120 とみなさず 50 のまま: 50/120*100 = 41
    expect(computePositionPercent(files, progress, 'manga')).toBe(41);
  });

  it('複数ファイルで isFinished の length 上乗せをしない', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: 100000 },
      { fileIndex: 1, length: 100000 }
    ];
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 0, isFinished: true }, // 完了でも 0 扱い
      { fileIndex: 1, position: 30000, isFinished: false }
    ];
    // 0 + 30000 = 30000 / 200000 = 15
    expect(computePositionPercent(files, progress, 'video')).toBe(15);
  });

  it('image type: fileIndex=0 の position / fileCount * 100', () => {
    const files: ContentFile[] = Array.from({ length: 20 }, (_, i) => ({
      fileIndex: i,
      length: null
    }));
    const progress: ProgressRecord[] = [{ fileIndex: 0, position: 4, isFinished: false }];
    // 4/20*100 = 20
    expect(computePositionPercent(files, progress, 'image')).toBe(20);
  });

  it('image type: 進捗なしなら null を返す', () => {
    const files: ContentFile[] = [
      { fileIndex: 0, length: null },
      { fileIndex: 1, length: null }
    ];
    expect(computePositionPercent(files, [], 'image')).toBeNull();
  });

  it('files が空なら null を返す', () => {
    expect(computePositionPercent([], [], 'manga')).toBeNull();
  });
});

describe('computeIsCompleted', () => {
  it('全ファイル分の isFinished=true レコードがある → true', () => {
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 0, isFinished: true },
      { fileIndex: 1, position: 0, isFinished: true },
      { fileIndex: 2, position: 0, isFinished: true }
    ];
    expect(computeIsCompleted(3, progress)).toBe(true);
  });

  it('isFinished=true が一部のみ → false', () => {
    const progress: ProgressRecord[] = [
      { fileIndex: 0, position: 0, isFinished: true },
      { fileIndex: 1, position: 0, isFinished: false }
    ];
    expect(computeIsCompleted(2, progress)).toBe(false);
  });

  it('progressRecords が空 → false', () => {
    expect(computeIsCompleted(1, [])).toBe(false);
  });

  it('fileCount=0 → false', () => {
    expect(computeIsCompleted(0, [])).toBe(false);
  });
});
