import { describe, it, expect } from 'vitest';
import {
  formatProgressLabel,
  formatMs,
  computeSeekPage,
  computeSeekMs,
  computeSeekOffset,
  formatSeekLabel,
  formatDetailProgressLabel
} from './progressLabel';

describe('formatMs', () => {
  it('1分未満: 0:30', () => {
    expect(formatMs(30000)).toBe('0:30');
  });

  it('22分54秒: 22:54', () => {
    expect(formatMs(22 * 60 * 1000 + 54 * 1000)).toBe('22:54');
  });

  it('1時間以上: 1:02:00', () => {
    expect(formatMs(62 * 60 * 1000)).toBe('1:02:00');
  });

  it('ちょうど1時間: 1:00:00', () => {
    expect(formatMs(3600000)).toBe('1:00:00');
  });
});

const base = {
  lastReadPosition: null as number | null,
  lastReadFileIndex: null as number | null,
  currentFileLength: null as number | null,
  fileCount: 1
};

describe('formatProgressLabel', () => {
  describe('manga / cg', () => {
    it('現在ページ / 総ページ を返す', () => {
      const result = formatProgressLabel({
        contentTypeId: 'manga',
        ...base,
        lastReadPosition: 5,
        lastReadFileIndex: 0,
        currentFileLength: 120,
        fileCount: 1
      });
      expect(result).toBe('5 / 120');
    });

    it('lastReadPosition が null なら null を返す', () => {
      expect(
        formatProgressLabel({ contentTypeId: 'manga', ...base, currentFileLength: 120 })
      ).toBeNull();
    });

    it('currentFileLength が null なら null を返す', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'cg',
          ...base,
          lastReadPosition: 5,
          lastReadFileIndex: 0
        })
      ).toBeNull();
    });
  });

  describe('image', () => {
    it('lastReadPosition / fileCount を返す', () => {
      const result = formatProgressLabel({
        contentTypeId: 'image',
        ...base,
        lastReadPosition: 5,
        lastReadFileIndex: 0,
        currentFileLength: null,
        fileCount: 20
      });
      expect(result).toBe('5 / 20');
    });

    it('lastReadPosition が null なら null を返す', () => {
      expect(formatProgressLabel({ contentTypeId: 'image', ...base, fileCount: 20 })).toBeNull();
    });
  });

  describe('video / audio / voice', () => {
    it('単一ファイル: 時間のみ表示', () => {
      const result = formatProgressLabel({
        contentTypeId: 'video',
        ...base,
        lastReadPosition: 22 * 60 * 1000 + 54 * 1000,
        lastReadFileIndex: 0,
        currentFileLength: 62 * 60 * 1000,
        fileCount: 1
      });
      expect(result).toBe('22:54 / 1:02:00');
    });

    it('複数ファイル: No.X/Y プレフィクス付き', () => {
      const result = formatProgressLabel({
        contentTypeId: 'audio',
        ...base,
        lastReadPosition: 22 * 60 * 1000 + 54 * 1000,
        lastReadFileIndex: 2,
        currentFileLength: 62 * 60 * 1000,
        fileCount: 8
      });
      expect(result).toBe('No.3/8 - 22:54 / 1:02:00');
    });

    it('lastReadPosition が null なら null を返す', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'video',
          ...base,
          lastReadFileIndex: 0,
          currentFileLength: 60000
        })
      ).toBeNull();
    });

    it('currentFileLength が null なら null を返す', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'voice',
          ...base,
          lastReadPosition: 30000,
          lastReadFileIndex: 0
        })
      ).toBeNull();
    });
  });

  describe('novel（文章）', () => {
    // 位置は文字オフセット、長さは総文字数
    it('読了率を % で返す', () => {
      const result = formatProgressLabel({
        contentTypeId: 'novel',
        ...base,
        lastReadPosition: 340,
        lastReadFileIndex: 0,
        currentFileLength: 1000,
        fileCount: 1
      });
      expect(result).toBe('34%');
    });

    it('currentFileLength（総文字数）が未確定なら null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'novel',
          ...base,
          lastReadPosition: 340,
          lastReadFileIndex: 0
        })
      ).toBeNull();
    });

    it('先頭 / 末尾は null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'novel',
          ...base,
          lastReadPosition: 0,
          currentFileLength: 1000
        })
      ).toBeNull();
      expect(
        formatProgressLabel({
          contentTypeId: 'novel',
          ...base,
          lastReadPosition: 1000,
          currentFileLength: 1000
        })
      ).toBeNull();
    });
  });

  describe('境界: 最初/最終ページは null を返す', () => {
    it('manga: lastReadPosition=1 (最初ページ) → null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'manga',
          ...base,
          lastReadPosition: 1,
          currentFileLength: 120,
          fileCount: 1
        })
      ).toBeNull();
    });

    it('manga: lastReadPosition=currentFileLength (最終ページ) → null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'cg',
          ...base,
          lastReadPosition: 120,
          currentFileLength: 120,
          fileCount: 1
        })
      ).toBeNull();
    });

    it('image: lastReadPosition=1 (最初) → null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'image',
          ...base,
          lastReadPosition: 1,
          lastReadFileIndex: 0,
          fileCount: 20
        })
      ).toBeNull();
    });

    it('image: lastReadPosition=fileCount (最終) → null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'image',
          ...base,
          lastReadPosition: 20,
          lastReadFileIndex: 0,
          fileCount: 20
        })
      ).toBeNull();
    });

    it('video 単一: lastReadPosition=0 (先頭) → null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'video',
          ...base,
          lastReadPosition: 0,
          lastReadFileIndex: 0,
          currentFileLength: 60000,
          fileCount: 1
        })
      ).toBeNull();
    });

    it('video 単一: lastReadPosition=currentFileLength (末尾) → null', () => {
      expect(
        formatProgressLabel({
          contentTypeId: 'video',
          ...base,
          lastReadPosition: 60000,
          lastReadFileIndex: 0,
          currentFileLength: 60000,
          fileCount: 1
        })
      ).toBeNull();
    });
  });

  it('未対応 contentTypeId なら null を返す', () => {
    expect(
      formatProgressLabel({
        contentTypeId: 'game',
        ...base,
        lastReadPosition: 1,
        lastReadFileIndex: 0,
        currentFileLength: 100,
        fileCount: 1
      })
    ).toBeNull();
  });
});

describe('computeSeekPage', () => {
  it('manga: 50% → 中央ページを返す', () => {
    expect(computeSeekPage(50, 'manga', 1, 120)).toBe(60);
  });

  it('manga: 0% → 1 (clamp)', () => {
    expect(computeSeekPage(0, 'manga', 1, 120)).toBe(1);
  });

  it('manga: 100% → totalPage (clamp)', () => {
    expect(computeSeekPage(100, 'manga', 1, 120)).toBe(120);
  });

  it('cg: 25% → 正しいページ', () => {
    expect(computeSeekPage(25, 'cg', 1, 40)).toBe(10);
  });

  it('image: 0% → 1 (最初のファイル)', () => {
    expect(computeSeekPage(0, 'image', 20, null)).toBe(1);
  });

  it('image: 100% → fileCount (最後のファイル)', () => {
    expect(computeSeekPage(100, 'image', 20, null)).toBe(20);
  });

  it('image: 50% → 中央のファイル番号', () => {
    // round(0.5 * 19) = 10 → page = 11
    expect(computeSeekPage(50, 'image', 20, null)).toBe(11);
  });

  it('manga: currentFileLength=null なら null', () => {
    expect(computeSeekPage(50, 'manga', 1, null)).toBeNull();
  });

  it('未対応 contentTypeId は null', () => {
    expect(computeSeekPage(50, 'video', 1, 60000)).toBeNull();
  });
});

describe('computeSeekMs', () => {
  it('50% → 中央の ms を返す', () => {
    expect(computeSeekMs(50, 60000)).toBe(30000);
  });

  it('0% → 0', () => {
    expect(computeSeekMs(0, 60000)).toBe(0);
  });

  it('100% → length (clamp)', () => {
    expect(computeSeekMs(100, 60000)).toBe(60000);
  });

  it('currentFileLength=null → null', () => {
    expect(computeSeekMs(50, null)).toBeNull();
  });

  it('小数点を Math.round で整数化する', () => {
    // 33% of 10000 = 3300
    expect(computeSeekMs(33, 10000)).toBe(3300);
  });
});

describe('computeSeekOffset', () => {
  it('50% → 中央の文字オフセット', () => {
    // round(0.5 * 999) = 500
    expect(computeSeekOffset(50, 1000)).toBe(500);
  });

  it('0% → 0 / 100% → 末尾の文字（totalLength - 1）', () => {
    expect(computeSeekOffset(0, 1000)).toBe(0);
    expect(computeSeekOffset(100, 1000)).toBe(999);
  });

  it('総文字数が未確定なら null', () => {
    expect(computeSeekOffset(50, null)).toBeNull();
  });
});

describe('formatSeekLabel', () => {
  it('manga: 50% → 60/120 を返す', () => {
    // round(50/100 * 120) = 60
    expect(formatSeekLabel(50, 'manga', 1, 120)).toBe('60 / 120');
  });

  it('manga: 0% → 1ページ目 (境界でも表示)', () => {
    expect(formatSeekLabel(0, 'manga', 1, 120)).toBe('1 / 120');
  });

  it('manga: 100% → 最終ページ (境界でも表示)', () => {
    expect(formatSeekLabel(100, 'manga', 1, 120)).toBe('120 / 120');
  });

  it('image: 50% → 11/20 を返す', () => {
    // round(0.5 * 19) = 10 → page 11
    expect(formatSeekLabel(50, 'image', 20, null)).toBe('11 / 20');
  });

  it('manga: currentFileLength=null なら null', () => {
    expect(formatSeekLabel(50, 'manga', 1, null)).toBeNull();
  });

  it('未対応 contentTypeId は null', () => {
    expect(formatSeekLabel(50, 'game', 1, null)).toBeNull();
  });

  describe('novel（文章）', () => {
    it('% 表記を返す', () => {
      expect(formatSeekLabel(34, 'novel', 1, 1000)).toBe('34%');
      expect(formatSeekLabel(0, 'novel', 1, 1000)).toBe('0%');
    });

    it('総文字数が未確定なら null', () => {
      expect(formatSeekLabel(50, 'novel', 1, null)).toBeNull();
    });
  });

  describe('video / audio', () => {
    it('50% → 現在時刻 / 総時間 を返す', () => {
      // 50% of 60000ms = 30000ms → 0:30 / 1:00
      expect(formatSeekLabel(50, 'video', 1, 60000)).toBe('0:30 / 1:00');
    });

    it('0% → 先頭時刻を表示', () => {
      expect(formatSeekLabel(0, 'audio', 1, 60000)).toBe('0:00 / 1:00');
    });

    it('100% → 末尾時刻を表示', () => {
      expect(formatSeekLabel(100, 'video', 1, 60000)).toBe('1:00 / 1:00');
    });

    it('currentFileLength=null → null', () => {
      expect(formatSeekLabel(50, 'video', 1, null)).toBeNull();
    });
  });
});

describe('formatDetailProgressLabel: 詳細ページの進捗ラベル', () => {
  const file = (fileIndex: number, length: number | null) => ({ fileIndex, length });
  const prog = (fileIndex: number, position: number, isFinished = false) => ({
    fileIndex,
    position,
    isFinished
  });

  const base = {
    contentTypeId: 'manga',
    totalPages: 128,
    files: [file(0, 128)],
    progress: [prog(0, 79)],
    progressPercent: 62,
    isCompleted: false
  };

  it('一度も開いていなければ null（進捗ブロックごと出さない）', () => {
    expect(formatDetailProgressLabel({ ...base, progressPercent: null })).toBeNull();
  });

  it('読了なら数を出さず「読了」', () => {
    expect(formatDetailProgressLabel({ ...base, isCompleted: true, progressPercent: 100 })).toBe(
      '読了'
    );
  });

  it('ページ物は「N / M ページ」', () => {
    expect(formatDetailProgressLabel(base)).toBe('79 / 128 ページ');
  });

  it('画像もページ表記', () => {
    expect(formatDetailProgressLabel({ ...base, contentTypeId: 'image' })).toBe('79 / 128 ページ');
  });

  // カード用の formatProgressLabel は 1 ページ目で null を返すが、こちらは必ず数を添える
  it('1ページ目でも数を出す（カード用と違い、バーの右肩なので必ず添える）', () => {
    expect(formatDetailProgressLabel({ ...base, progress: [prog(0, 1)], progressPercent: 1 })).toBe(
      '1 / 128 ページ'
    );
  });

  it('複数ファイルなら前のファイルのページ数を足した通しページで出す', () => {
    const label = formatDetailProgressLabel({
      ...base,
      totalPages: 260,
      files: [file(0, 128), file(1, 132)],
      progress: [prog(0, 128, true), prog(1, 3)]
    });
    expect(label).toBe('131 / 260 ページ');
  });

  it('分母を持たない（totalPages 0）なら % に落とす', () => {
    expect(formatDetailProgressLabel({ ...base, totalPages: 0 })).toBe('62%');
  });

  it('進捗レコードが無ければ % に落とす', () => {
    expect(formatDetailProgressLabel({ ...base, progress: [] })).toBe('62%');
  });

  it('時間物は「M:SS / M:SS」', () => {
    const label = formatDetailProgressLabel({
      ...base,
      contentTypeId: 'video',
      files: [file(0, 2700000)],
      progress: [prog(0, 754000)]
    });
    expect(label).toBe('12:34 / 45:00');
  });

  // ファイル単位で完結するので通しにしない（2曲目の 0:30 は「0:30 / その曲の長さ」）
  it('複数トラックは最後に触ったトラックの中の位置で出す', () => {
    const label = formatDetailProgressLabel({
      ...base,
      contentTypeId: 'audio',
      files: [file(0, 240000), file(1, 180000)],
      progress: [prog(0, 240000, true), prog(1, 30000)]
    });
    expect(label).toBe('0:30 / 3:00');
  });

  it('長さが分からなければ % に落とす', () => {
    const label = formatDetailProgressLabel({
      ...base,
      contentTypeId: 'video',
      files: [file(0, null)],
      progress: [prog(0, 754000)]
    });
    expect(label).toBe('62%');
  });

  // 小説の位置は文字オフセットなので「12345 / 98765 文字」に意味が無い
  it('小説は % のまま', () => {
    expect(
      formatDetailProgressLabel({ ...base, contentTypeId: 'novel', progress: [prog(0, 12345)] })
    ).toBe('62%');
  });
});
