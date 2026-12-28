import { describe, it, expect } from 'vitest';
import {
  carriedCount,
  formatActiveMeta,
  formatBookmarkResultHeadline,
  formatBookmarkResultNote,
  formatCarriedBreakdown,
  formatDuration,
  formatHistoryMeta,
  formatRemoteNote,
  summarizeJobFiles
} from './uploadTaskFormat';
import type { BookmarkCarryResult } from '../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import { createJob } from '../../contexts/uploadQueueJobs';
import { createMockCollectedSlotFiles } from '../../test-utils/mockFileSlot';

const local = (y: number, m: number, d: number, h: number, min: number) =>
  new Date(y, m - 1, d, h, min);
const GB = 1024 ** 3;

describe('formatActiveMeta', () => {
  it('ファイル数・サイズ・開始時刻（formatSize に合わせ GB は小数 2 桁）', () => {
    expect(
      formatActiveMeta({ fileCount: 3, totalBytes: 2.4 * GB }, local(2026, 11, 21, 21, 14))
    ).toBe('3 ファイル・2.40 GB・開始 21:14');
  });

  it('時・分は 0 埋め', () => {
    expect(formatActiveMeta({ fileCount: 1, totalBytes: 512 }, local(2026, 1, 2, 3, 4))).toBe(
      '1 ファイル・512 B・開始 03:04'
    );
  });
});

describe('formatHistoryMeta', () => {
  const summary = { fileCount: 3, totalBytes: 5 * 1024 * 1024 };

  it('同じ日なら終了は時刻だけ', () => {
    expect(
      formatHistoryMeta(summary, local(2026, 11, 21, 21, 14), local(2026, 11, 21, 21, 31))
    ).toBe('3 ファイル・5.0 MB・2026/11/21 21:14 → 21:31（17 分）');
  });

  it('日付をまたぐなら終了にも日付を付ける', () => {
    expect(
      formatHistoryMeta(summary, local(2026, 11, 21, 23, 50), local(2026, 11, 22, 0, 10))
    ).toBe('3 ファイル・5.0 MB・2026/11/21 23:50 → 2026/11/22 00:10（20 分）');
  });

  it('終わっていなければ開始だけ', () => {
    expect(formatHistoryMeta(summary, local(2026, 11, 21, 21, 14), null)).toBe(
      '3 ファイル・5.0 MB・2026/11/21 21:14'
    );
  });
});

describe('formatDuration', () => {
  it.each([
    [30_000, '1 分未満'],
    [60_000, '1 分'],
    [17 * 60_000, '17 分'],
    [60 * 60_000, '1 時間'],
    [65 * 60_000, '1 時間 5 分']
  ])('%i ms → %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe('formatRemoteNote', () => {
  it('別の端末で送信中 / 応答なし', () => {
    expect(formatRemoteNote(3, false)).toBe('別の端末で送信中（3 分前に更新）');
    expect(formatRemoteNote(0, false)).toBe('別の端末で送信中（1 分以内に更新）');
    expect(formatRemoteNote(5, true)).toBe('応答なし（5 分前に更新）');
  });
});

describe('summarizeJobFiles', () => {
  it('File・fileMetas・採録の束をすべて数える', () => {
    const j = createJob({
      contentId: 1,
      contentTitle: 't',
      contentTypeId: null,
      fileSlots: [
        {
          id: 'a',
          type: 'main',
          label: '',
          contentTypeId: '',
          files: [new File([new Uint8Array(10)], 'a.zip')]
        },
        {
          id: 'b',
          type: 'variant',
          label: '',
          contentTypeId: '',
          files: [],
          fileMetas: [{ name: 'b.zip', size: 20, lastModified: 0, type: '' }]
        },
        {
          id: 'c',
          type: 'variant',
          label: '',
          contentTypeId: '',
          files: [],
          collectedFiles: createMockCollectedSlotFiles({ fileCount: 4, totalBytes: 100 })
        }
      ]
    });
    expect(summarizeJobFiles(j)).toEqual({ fileCount: 6, totalBytes: 130 });
  });
});

describe('ブックマーク結果の文言', () => {
  const result = (o: Partial<BookmarkCarryResult> = {}): BookmarkCarryResult => ({
    carried: { sameName: 3, hash: 1, singleFile: 0 },
    deleted: 2,
    deletedItems: [],
    carriedItems: [],
    others: { carried: 0, deleted: 0 },
    ...o
  });

  it('引き継ぎと削除の件数を片方 0 なら省いて並べる', () => {
    expect(carriedCount(result())).toBe(4);
    expect(formatBookmarkResultHeadline(result())).toBe('4 件を引き継ぎ、2 件を削除');
    expect(formatBookmarkResultHeadline(result({ deleted: 0 }))).toBe('4 件を引き継ぎ');
    expect(
      formatBookmarkResultNote(result({ carried: { sameName: 0, hash: 0, singleFile: 0 } }))
    ).toBe('ブックマーク 2 件を削除');
  });

  it('どちらも 0 なら null', () => {
    const none = result({ carried: { sameName: 0, hash: 0, singleFile: 0 }, deleted: 0 });
    expect(formatBookmarkResultHeadline(none)).toBeNull();
    expect(formatBookmarkResultNote(none)).toBeNull();
    expect(formatCarriedBreakdown(none)).toBeNull();
  });

  it('内訳は 0 を省く', () => {
    expect(formatCarriedBreakdown(result())).toBe('引き継ぎ: 同じ名前 3 ・ 絵で照合 1');
    expect(
      formatCarriedBreakdown(result({ carried: { sameName: 0, hash: 0, singleFile: 2 } }))
    ).toBe('引き継ぎ: 1 ファイル同士 2');
  });
});
