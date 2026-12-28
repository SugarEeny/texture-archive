import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  ADOPT_CHOICE_LABEL,
  adoptChoicesFor,
  buildFileSourceMessage,
  buildMergeMessage,
  canAdoptUnion,
  defaultTransferChoice,
  formatDiffValue,
  formatBriefLength,
  formatMatchSummary,
  pickKeepBrief,
  splitDiffFields
} from './duplicatePlan';
import { createMockDuplicateBrief, createMockDuplicatePair } from '@/test-utils/mockDuplicates';

describe('pickKeepBrief', () => {
  it('合計ファイルサイズが大きい方を残す（高画質版を残す）', () => {
    const a = createMockDuplicateBrief({ id: 1, totalBytes: 1000 });
    const b = createMockDuplicateBrief({ id: 2, totalBytes: 5000 });
    expect(pickKeepBrief(a, b).id).toBe(2);
    // 引数の順番で結果が変わらない
    expect(pickKeepBrief(b, a).id).toBe(2);
  });

  it('サイズが同じならページ数が多い方を残す', () => {
    const a = createMockDuplicateBrief({ id: 1, totalBytes: 1000, totalLength: 10 });
    const b = createMockDuplicateBrief({ id: 2, totalBytes: 1000, totalLength: 30 });
    expect(pickKeepBrief(a, b).id).toBe(2);
  });

  it('サイズもページ数も同じなら登録が古い方を残す', () => {
    const a = createMockDuplicateBrief({ id: 1, createdAt: '2026-05-05T00:00:00.000Z' });
    const b = createMockDuplicateBrief({ id: 2, createdAt: '2026-01-01T00:00:00.000Z' });
    expect(pickKeepBrief(a, b).id).toBe(2);
    expect(pickKeepBrief(b, a).id).toBe(2);
  });

  it('日付が読めないときは順序を作らず a に倒す', () => {
    const a = createMockDuplicateBrief({ id: 1, createdAt: 'not-a-date' });
    const b = createMockDuplicateBrief({ id: 2 });
    expect(pickKeepBrief(a, b).id).toBe(1);
  });
});

describe('defaultTransferChoice', () => {
  it('ファイル数が同じなら移す', () => {
    const pair = createMockDuplicatePair({
      a: createMockDuplicateBrief({ id: 1, fileCount: 3 }),
      b: createMockDuplicateBrief({ id: 2, fileCount: 3 })
    });
    expect(defaultTransferChoice(pair)).toBe('transfer');
  });

  // 3 番目のファイルどうしが同じ中身とは限らないので、黙って移さない
  it('ファイル数が違うなら捨てる', () => {
    const pair = createMockDuplicatePair({
      a: createMockDuplicateBrief({ id: 1, fileCount: 1 }),
      b: createMockDuplicateBrief({ id: 2, fileCount: 3 })
    });
    expect(defaultTransferChoice(pair)).toBe('discard');
  });
});

describe('採用の選択肢', () => {
  it('タグとクリエイターだけ union を選べる', () => {
    expect(canAdoptUnion('tags')).toBe(true);
    expect(canAdoptUnion('creators')).toBe(true);
    expect(canAdoptUnion('title')).toBe(false);
    expect(adoptChoicesFor('tags')).toEqual(['keep', 'drop', 'union']);
    expect(adoptChoicesFor('title')).toEqual(['keep', 'drop']);
  });

  it('全ての選択肢に日本語ラベルがある', () => {
    expect(ADOPT_CHOICE_LABEL.keep).toBe('残す側');
    expect(ADOPT_CHOICE_LABEL.drop).toBe('消える側');
    expect(ADOPT_CHOICE_LABEL.union).toBe('両方');
  });
});

describe('splitDiffFields', () => {
  it('same の項目を折りたたむ側へ分ける', () => {
    const diff = [
      { key: 'title', label: 'タイトル', keepValue: 'A', dropValue: 'B', same: false },
      { key: 'label', label: 'ラベル', keepValue: 'x', dropValue: 'x', same: true }
    ];
    const { changed, unchanged } = splitDiffFields(diff);
    expect(changed.map((f) => f.key)).toEqual(['title']);
    expect(unchanged.map((f) => f.key)).toEqual(['label']);
  });
});

describe('表示の整形', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('日付の項目は日付だけなら暦の日付、時刻があれば端末の TZ で時刻まで', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(formatDiffValue('2023-10-17', 'releaseDate')).toBe('2023/10/17');
    vi.stubEnv('TZ', 'Asia/Tokyo');
    expect(formatDiffValue('2023-10-17T14:52:41.000Z', 'releaseDate')).toBe('2023/10/17 23:52:41');
    expect(formatDiffValue(null, 'releaseDate')).toBe('未設定');
  });

  it('日付以外の項目は値のまま', () => {
    expect(formatDiffValue('2023-10-17', 'title')).toBe('2023-10-17');
  });

  it('null と空文字は「未設定」にする', () => {
    expect(formatDiffValue(null)).toBe('未設定');
    expect(formatDiffValue('')).toBe('未設定');
    expect(formatDiffValue('5')).toBe('5');
  });
});

describe('結果の文言', () => {
  it('実体を寄せた結果に解放量が入る', () => {
    const msg = buildFileSourceMessage('作品B', {
      freedBytes: 2048,
      transferredProgress: 2,
      transferredBookmarks: 0,
      removedAnnotations: 4
    });
    expect(msg).toContain('作品B');
    expect(msg).toContain('に共有');
    expect(msg).toContain('2.0 KB');
    expect(msg).toContain('進捗 2 件を引き継ぎ');
    // 0 件の引き継ぎは出さないが、消えたものは必ず出す
    expect(msg).not.toContain('しおり');
    expect(msg).toContain('注釈 4 件を削除');
  });

  it('統合の結果に購入記録の移動件数が入る', () => {
    const msg = buildMergeMessage('作品B', {
      movedBookmarks: 2,
      movedProgress: 1,
      movedPriceRecords: 3,
      movedViewSessions: 4,
      removedAnnotations: 0
    });
    expect(msg).toContain('に統合');
    expect(msg).toContain('購入記録 3 件');
    expect(msg).not.toContain('注釈');
  });
});

describe('formatMatchSummary', () => {
  it('画像・動画は「代表点 x/y 点が一致」', () => {
    expect(
      formatMatchSummary(createMockDuplicatePair({ kind: 'image', matched: 15, compared: 16 }))
    ).toBe('代表点 15/16 点が一致');
    expect(
      formatMatchSummary(createMockDuplicatePair({ kind: 'video', matched: 3, compared: 16 }))
    ).toBe('代表点 3/16 点が一致');
  });

  it('音声は「トラック x/y が一致」', () => {
    expect(
      formatMatchSummary(createMockDuplicatePair({ kind: 'audio', matched: 3, compared: 3 }))
    ).toBe('トラック 3/3 が一致');
  });

  // 分母が無い = 精査できなかった。理由を隠すと「0/0 が一致」という意味不明な文になる
  it('比較の分母が 0 なら精査できなかった理由をそのまま出す', () => {
    expect(
      formatMatchSummary(
        createMockDuplicatePair({
          kind: 'audio',
          matched: 0,
          compared: 0,
          reason: 'ハッシュのあるトラックが無い'
        })
      )
    ).toBe('ハッシュのあるトラックが無い');
  });
});

describe('formatBriefLength', () => {
  it('画像系はページ数', () => {
    expect(
      formatBriefLength(
        createMockDuplicateBrief({ id: 1, contentTypeId: 'manga', totalLength: 214 })
      )
    ).toBe('214 ページ');
  });

  it('動画・音声は分と秒（totalLength はミリ秒）', () => {
    expect(
      formatBriefLength(
        createMockDuplicateBrief({ id: 1, contentTypeId: 'video', totalLength: 2_892_000 })
      )
    ).toBe('48 分 12 秒');
    expect(
      formatBriefLength(
        createMockDuplicateBrief({ id: 1, contentTypeId: 'audio', totalLength: 59_400 })
      )
    ).toBe('0 分 59 秒');
  });

  it('長さが 0 か未知の種別なら null（行ごと描かない）', () => {
    expect(
      formatBriefLength(createMockDuplicateBrief({ id: 1, contentTypeId: 'manga', totalLength: 0 }))
    ).toBeNull();
    expect(
      formatBriefLength(createMockDuplicateBrief({ id: 1, contentTypeId: 'game', totalLength: 5 }))
    ).toBeNull();
  });
});
