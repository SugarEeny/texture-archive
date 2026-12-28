import { describe, it, expect } from 'vitest';
import {
  MERGE_KIND_TEXT,
  MERGE_KEEP_CURRENT_SUFFIX,
  mergeFavoritesLine,
  mergeLinksLine,
  mergePlansLine,
  mergeContractsLine,
  mergeDomainsLine,
  mergeInboxRowsLine,
  mergeInboxDroppedLine,
  mergeAliasBecomesLine,
  mergeIntroText,
  mergeCandidateSubtitle,
  rankMergeCandidates,
  toCreatorMergeCandidate,
  toPlatformMergeCandidate,
  toPublisherMergeCandidate,
  toSeriesMergeCandidate,
  type MergeCandidateEntity
} from './entityMerge';
import type { CreatorWithUsage, PublisherWithUsage, SeriesWithUsage } from '../services/api/types';
import type { PlatformWithUsage } from '../services/api/platformTypes';

/** 候補1件を組み立てる。テストで気にしない項目は既定値で埋める */
function candidate(overrides: Partial<MergeCandidateEntity> & { id: number; name: string }) {
  return { usageCount: 0, aliases: [], ...overrides };
}

describe('MERGE_KIND_TEXT', () => {
  it('クリエイターの見出しと名前ラジオの文言', () => {
    expect(MERGE_KIND_TEXT.creator.dialogTitle).toBe('クリエイターを統合');
    expect(MERGE_KIND_TEXT.creator.nameRadioHeading).toBe('どちらの名前を正にするか');
    expect(MERGE_KIND_TEXT.creator.keepOtherSuffix).toBe('（こちらを正式名にする）');
  });

  it('出版社の見出し', () => {
    expect(MERGE_KIND_TEXT.publisher.dialogTitle).toBe('パブリッシャーを統合');
    expect(MERGE_KIND_TEXT.publisher.nameRadioHeading).toBe('どちらの名前を正にするか');
  });

  it('シリーズは「タイトル」と呼ぶ', () => {
    expect(MERGE_KIND_TEXT.series.dialogTitle).toBe('シリーズを統合');
    expect(MERGE_KIND_TEXT.series.nameRadioHeading).toBe('どちらのタイトルを正にするか');
    expect(MERGE_KIND_TEXT.series.keepOtherSuffix).toBe('（こちらを正式タイトルにする）');
  });

  it('下見の1行目は種別ごとに対象・動詞が変わる', () => {
    expect(MERGE_KIND_TEXT.creator.contentsLine(3)).toBe('作品 3件の付与を移します');
    expect(MERGE_KIND_TEXT.publisher.contentsLine(0)).toBe('作品 0件のパブリッシャーが変わります');
    expect(MERGE_KIND_TEXT.series.contentsLine(12)).toBe('作品 12件のシリーズが変わります');
  });
});

describe('共通の文言', () => {
  it('このまま残す側の補足', () => {
    expect(MERGE_KEEP_CURRENT_SUFFIX).toBe('（このまま残す）');
  });

  it('お気に入り・リンク・購読プランの件数行', () => {
    expect(mergeFavoritesLine(1)).toBe('お気に入り 1件');
    expect(mergeLinksLine(2)).toBe('リンク 2件');
    expect(mergePlansLine(0)).toBe('購読プラン 0件');
    expect(mergeContractsLine(2)).toBe('契約 2件');
    expect(mergeDomainsLine(1)).toBe('ドメイン 1件');
    expect(mergeInboxRowsLine(4)).toBe('取り込みの受け皿 4件');
    expect(mergeInboxDroppedLine(3)).toBe('重複して捨てる受け皿 3件');
  });

  it('別名になる旨の1文', () => {
    expect(mergeAliasBecomesLine('やまだ太郎', '山田太郎')).toBe(
      '『やまだ太郎』は『山田太郎』の別名になります'
    );
  });

  it('ダイアログ冒頭の説明文', () => {
    expect(mergeIntroText('やまだ太郎')).toBe(
      'やまだ太郎 を、選んだ相手へ統合します。取り消しはできません。'
    );
  });
});

describe('mergeCandidateSubtitle', () => {
  it('区別用テキストと件数を全角スペースでつなぐ', () => {
    expect(mergeCandidateSubtitle('イラストレーター', 24)).toBe('イラストレーター　24件');
  });

  it('区別用テキストが無ければ「-」にする', () => {
    expect(mergeCandidateSubtitle(null, 1)).toBe('-　1件');
  });

  it('区別用テキストが未指定（undefined）でも「-」にする', () => {
    expect(mergeCandidateSubtitle(undefined, 0)).toBe('-　0件');
  });

  it('区別用テキストが空文字でも「-」にする', () => {
    expect(mergeCandidateSubtitle('   ', 3)).toBe('-　3件');
  });
});

describe('rankMergeCandidates', () => {
  it('自分自身を候補から除く', () => {
    const entities = [
      candidate({ id: 1, name: '山田太郎' }),
      candidate({ id: 2, name: '山田花子' })
    ];

    const ranked = rankMergeCandidates(entities, '', 1);

    expect(ranked.map((r) => r.entity.id)).toEqual([2]);
  });

  it('名前が前方一致する候補を拾う', () => {
    const entities = [
      candidate({ id: 1, name: '山田太郎' }),
      candidate({ id: 2, name: '鈴木太郎' })
    ];

    const ranked = rankMergeCandidates(entities, '山田', 99);

    expect(ranked.map((r) => r.entity.id)).toEqual([1]);
    expect(ranked[0].matchKind).toBe('prefix');
  });

  it('名前が部分一致する候補も拾う（前方一致より下位）', () => {
    const entities = [
      candidate({ id: 1, name: '田中太郎' }), // '田' で始まる → 前方一致
      candidate({ id: 2, name: '山田太郎' }) // '田' を含むが先頭ではない → 部分一致
    ];

    const ranked = rankMergeCandidates(entities, '田', 99);

    expect(ranked.map((r) => r.entity.id)).toEqual([1, 2]);
    expect(ranked[0].matchKind).toBe('prefix');
    expect(ranked[1].matchKind).toBe('partial');
  });

  it('別名にも当たる', () => {
    const entities = [
      candidate({ id: 1, name: '山田太郎', aliases: ['やまだ太郎'] }),
      candidate({ id: 2, name: '鈴木花子' })
    ];

    const ranked = rankMergeCandidates(entities, 'やまだ', 99);

    expect(ranked.map((r) => r.entity.id)).toEqual([1]);
  });

  it('ひらがな入力でカタカナ名を引ける（kanaMatch）', () => {
    const entities = [candidate({ id: 1, name: 'ヤマダ商店' })];

    const ranked = rankMergeCandidates(entities, 'やまだ', 99);

    expect(ranked.map((r) => r.entity.id)).toEqual([1]);
  });

  it('読み（nameReading。出版社のみ）にもかなを区別せず当たる', () => {
    const entities = [
      candidate({ id: 1, name: '星空工房', nameReading: 'ホシゾラコウボウ' }),
      candidate({ id: 2, name: '月夜書房', nameReading: null })
    ];

    const ranked = rankMergeCandidates(entities, 'ほしぞら', 99);

    expect(ranked).toEqual([{ entity: entities[0], matchKind: 'prefix' }]);
  });

  it('マッチしない候補は落ちる', () => {
    const entities = [candidate({ id: 1, name: '山田太郎' })];

    expect(rankMergeCandidates(entities, '存在しない', 99)).toEqual([]);
  });

  it('同じマッチ種別の中では実績件数の多い順', () => {
    const entities = [
      candidate({ id: 1, name: '山田A', usageCount: 2 }),
      candidate({ id: 2, name: '山田B', usageCount: 9 }),
      candidate({ id: 3, name: '山田C', usageCount: 5 })
    ];

    const ranked = rankMergeCandidates(entities, '山田', 99);

    expect(ranked.map((r) => r.entity.id)).toEqual([2, 3, 1]);
  });

  it('件数が同じなら名前順（ja）', () => {
    const entities = [
      candidate({ id: 1, name: 'やまだ', usageCount: 1 }),
      candidate({ id: 2, name: 'あさひ', usageCount: 1 })
    ];

    const ranked = rankMergeCandidates(entities, '', 99);

    expect(ranked.map((r) => r.entity.id)).toEqual([2, 1]);
  });

  it('クエリが空なら全員（自分以外）が前方一致扱いで実績順に並ぶ', () => {
    const entities = [
      candidate({ id: 1, name: 'A', usageCount: 2 }),
      candidate({ id: 2, name: 'B', usageCount: 9 })
    ];

    const ranked = rankMergeCandidates(entities, '', 99);

    expect(ranked.every((r) => r.matchKind === 'prefix')).toBe(true);
    expect(ranked.map((r) => r.entity.id)).toEqual([2, 1]);
  });

  it('区別用テキスト（distinguishingText）を含む候補の元データをそのまま保持する', () => {
    const entities = [
      candidate({ id: 1, name: '山田太郎', distinguishingText: 'イラストレーター' }),
      candidate({ id: 2, name: '山田太郎', distinguishingText: null })
    ];

    const ranked = rankMergeCandidates(entities, '山田', 99);

    expect(ranked.map((r) => r.entity.distinguishingText)).toEqual(
      expect.arrayContaining(['イラストレーター', null])
    );
  });
});

describe('toCreatorMergeCandidate', () => {
  it('CreatorWithUsage を MergeCandidateEntity へ正規化する', () => {
    const creator: CreatorWithUsage = {
      id: 1,
      name: '山田太郎',
      distinguishingText: 'イラストレーター',
      iconPath: '/creators/1/icon.webp',
      coverPath: null,
      usageCount: 3,
      links: [],
      aliases: ['やまだ太郎'],
      adult: null,
      roleIds: []
    };

    expect(toCreatorMergeCandidate(creator)).toEqual({
      id: 1,
      name: '山田太郎',
      usageCount: 3,
      aliases: ['やまだ太郎'],
      distinguishingText: 'イラストレーター',
      iconPath: '/creators/1/icon.webp'
    });
  });
});

describe('toPublisherMergeCandidate', () => {
  it('PublisherWithUsage を MergeCandidateEntity へ正規化する（distinguishingText を持たない）', () => {
    const publisher: PublisherWithUsage = {
      id: 2,
      name: 'すたじお',
      nameReading: null,
      iconPath: null,
      usageCount: 5,
      links: [],
      aliases: []
    };

    expect(toPublisherMergeCandidate(publisher)).toEqual({
      id: 2,
      name: 'すたじお',
      nameReading: null,
      usageCount: 5,
      aliases: [],
      iconPath: null
    });
  });

  it('読み（nameReading）を引き継ぐ', () => {
    const publisher: PublisherWithUsage = {
      id: 3,
      name: '星空工房',
      nameReading: 'ホシゾラコウボウ',
      iconPath: null,
      usageCount: 0,
      links: [],
      aliases: []
    };

    expect(toPublisherMergeCandidate(publisher).nameReading).toBe('ホシゾラコウボウ');
  });
});

describe('toSeriesMergeCandidate', () => {
  it('SeriesWithUsage の title を name として正規化する', () => {
    const series: SeriesWithUsage = {
      id: 3,
      title: '銀河鉄道',
      usageCount: 8,
      aliases: ['ぎんてつ']
    };

    expect(toSeriesMergeCandidate(series)).toEqual({
      id: 3,
      name: '銀河鉄道',
      usageCount: 8,
      aliases: ['ぎんてつ']
    });
  });
});

describe('toPlatformMergeCandidate', () => {
  const platform: PlatformWithUsage = {
    id: 4,
    name: 'サンプルサブスク',
    type: 'subscription',
    iconPath: 'platforms/4/icon.webp',
    domains: ['example.com'],
    aliases: ['旧サブスク'],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 7
  };

  it('PlatformWithUsage を正規化し、区別用テキストに種別名を入れる', () => {
    expect(toPlatformMergeCandidate(platform)).toEqual({
      id: 4,
      name: 'サンプルサブスク',
      usageCount: 7,
      aliases: ['旧サブスク'],
      distinguishingText: 'サブスクリプション',
      iconPath: 'platforms/4/icon.webp',
      provisional: false
    });
  });

  it('仮登録の行は provisional: true を持つ（候補に印を出すため）', () => {
    expect(toPlatformMergeCandidate({ ...platform, provisional: true }).provisional).toBe(true);
  });
});
