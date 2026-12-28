// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildMergeDiff, resolveMergeUpdate, type MergeCandidate } from './mergePlan';

const work = (over: Partial<MergeCandidate> = {}): MergeCandidate => ({
  id: 1,
  title: '作品',
  score: 3,
  label: null,
  externalId: null,
  description: null,
  url: null,
  releaseDate: null,
  releasedAt: null,
  volNumber: null,
  seriesId: null,
  maturityRatingId: null,
  // 種別なし（購入 / 定期購読 / SNS のどれでもない）が既定。日付欄の呼び名の検算は
  // 「日付欄の呼び名」describe で個別に platformType を指定する
  platformType: 'other',
  tagIds: [],
  creatorKeys: [],
  ...over
});

describe('buildMergeDiff', () => {
  it('値が違う項目を差分として出す', () => {
    const d = buildMergeDiff(work({ title: 'A' }), work({ id: 2, title: 'B' }));
    const title = d.find((f) => f.key === 'title')!;
    expect(title.same).toBe(false);
    expect(title.keepValue).toBe('A');
    expect(title.dropValue).toBe('B');
  });

  it('値が同じ項目も返すが same を立てる（画面で折りたためるように）', () => {
    const d = buildMergeDiff(work({ title: 'A' }), work({ id: 2, title: 'A' }));
    expect(d.find((f) => f.key === 'title')!.same).toBe(true);
  });

  it('片方だけ値がある場合も差分になる', () => {
    const d = buildMergeDiff(work({ url: null }), work({ id: 2, url: 'https://x' }));
    const url = d.find((f) => f.key === 'url')!;
    expect(url.same).toBe(false);
    expect(url.keepValue).toBeNull();
    expect(url.dropValue).toBe('https://x');
  });

  it('紹介文も項目として比べ、drop を採れば書き込む', () => {
    const keep = work({ description: null });
    const drop = work({ id: 2, description: '紹介' });
    const f = buildMergeDiff(keep, drop).find((x) => x.key === 'description')!;
    expect(f.label).toBe('紹介文');
    expect(f.same).toBe(false);
    expect(resolveMergeUpdate(keep, drop, { description: 'drop' }).scalars.description).toBe(
      '紹介'
    );
  });

  it('タグとクリエイターは集合として比べる（順序に依存しない）', () => {
    const d = buildMergeDiff(work({ tagIds: [1, 2, 3] }), work({ id: 2, tagIds: [3, 2, 1] }));
    expect(d.find((f) => f.key === 'tags')!.same).toBe(true);
  });

  it('集合が違えば差分になる', () => {
    const d = buildMergeDiff(work({ tagIds: [1, 2] }), work({ id: 2, tagIds: [1, 2, 3] }));
    expect(d.find((f) => f.key === 'tags')!.same).toBe(false);
  });

  it('人が読めるラベルを持つ', () => {
    for (const f of buildMergeDiff(work(), work({ id: 2 }))) {
      expect(f.label.length).toBeGreaterThan(0);
    }
  });

  it('日付は比較できる形で出す', () => {
    const d = buildMergeDiff(
      work({ releaseDate: new Date('2024-01-01') }),
      work({ id: 2, releaseDate: new Date('2024-01-01') })
    );
    expect(d.find((f) => f.key === 'releaseDate')!.same).toBe(true);
  });

  // 日付と時刻は 1 つの項目。日付だけは YYYY-MM-DD、時刻があれば瞬間の ISO（画面が端末の TZ で整形する）
  it('日付と時刻を 1 つの項目として出す', () => {
    const d = buildMergeDiff(
      work({ releaseDate: new Date('2023-10-17') }),
      work({
        id: 2,
        releaseDate: new Date('2023-10-17'),
        releasedAt: new Date('2023-10-17T14:52:41Z')
      })
    );
    const f = d.find((x) => x.key === 'releaseDate')!;
    expect(f.keepValue).toBe('2023-10-17');
    expect(f.dropValue).toBe('2023-10-17T14:52:41.000Z');
    // 同じ日でも片方にだけ時刻があれば違う（時刻を選ばせる）
    expect(f.same).toBe(false);
    expect(d.some((x) => x.key === 'releasedAt')).toBe(false);
  });

  describe('日付欄の呼び名', () => {
    // 呼び名は「残す側（keep）」の種別で決まる。呼び名の表そのものの検算は
    // server/helpers/releaseDateLabel.test.ts が持つ
    it('買い切りの作品を残すと「発売日」になる', () => {
      const d = buildMergeDiff(
        work({ platformType: 'purchase' }),
        work({ id: 2, platformType: 'other' })
      );
      expect(d.find((f) => f.key === 'releaseDate')!.label).toBe('発売日');
    });

    it('SNS の作品を残すと「投稿日」になる', () => {
      const d = buildMergeDiff(
        work({ platformType: 'social_media' }),
        work({ id: 2, platformType: 'other' })
      );
      expect(d.find((f) => f.key === 'releaseDate')!.label).toBe('投稿日');
    });

    // drop（消える側）の種別は無関係。keep が SNS なら drop が買い切りでも投稿日のまま
    it('種別は keep 側だけで決まり、drop 側は無視する', () => {
      const d = buildMergeDiff(
        work({ platformType: 'social_media' }),
        work({ id: 2, platformType: 'purchase' })
      );
      expect(d.find((f) => f.key === 'releaseDate')!.label).toBe('投稿日');
    });
  });
});

describe('resolveMergeUpdate', () => {
  const keep = work({
    id: 1,
    title: 'A',
    score: 3,
    url: null,
    tagIds: [1],
    creatorKeys: ['9:art']
  });
  const drop = work({
    id: 2,
    title: 'B',
    score: 5,
    url: 'https://x',
    tagIds: [2],
    creatorKeys: ['8:art']
  });

  it('既定では残す側の値を保つ', () => {
    const r = resolveMergeUpdate(keep, drop, {});
    expect(r.scalars.title).toBeUndefined(); // 変更なし
    expect(r.tagIds).toBeUndefined();
  });

  it('消える側を採用すると書き換える値が出る', () => {
    const r = resolveMergeUpdate(keep, drop, { title: 'drop', score: 'drop' });
    expect(r.scalars.title).toBe('B');
    expect(r.scalars.score).toBe(5);
  });

  it('残す側を明示しても変更は出ない', () => {
    const r = resolveMergeUpdate(keep, drop, { title: 'keep' });
    expect(r.scalars.title).toBeUndefined();
  });

  it('集合は統合を選べる', () => {
    const r = resolveMergeUpdate(keep, drop, { tags: 'union', creators: 'union' });
    expect(r.tagIds!.sort()).toEqual([1, 2]);
    expect(r.creatorKeys!.sort()).toEqual(['8:art', '9:art']);
  });

  it('集合は消える側だけを採ることもできる', () => {
    const r = resolveMergeUpdate(keep, drop, { tags: 'drop' });
    expect(r.tagIds).toEqual([2]);
  });

  it('知らないキーは無視する（古い画面からの指定で落ちない）', () => {
    const r = resolveMergeUpdate(keep, drop, { nonexistent: 'drop' } as Record<string, 'drop'>);
    expect(r.scalars).toEqual({});
  });

  it('日付で消える側を採ると時刻も消える側から採る', () => {
    const keep = work({
      releaseDate: new Date('2023-10-17'),
      releasedAt: new Date('2023-10-17T01:00:00Z')
    });
    const drop = work({ id: 2, releaseDate: new Date('2023-10-20'), releasedAt: null });
    expect(resolveMergeUpdate(keep, drop, { releaseDate: 'drop' }).scalars).toEqual({
      releaseDate: new Date('2023-10-20'),
      releasedAt: null
    });
  });

  it('日付が同じでも時刻が違えば、消える側の時刻を採れる', () => {
    const keep = work({ releaseDate: new Date('2023-10-17') });
    const drop = work({
      id: 2,
      releaseDate: new Date('2023-10-17'),
      releasedAt: new Date('2023-10-17T14:52:41Z')
    });
    expect(resolveMergeUpdate(keep, drop, { releaseDate: 'drop' }).scalars).toEqual({
      releaseDate: new Date('2023-10-17'),
      releasedAt: new Date('2023-10-17T14:52:41Z')
    });
  });

  it('同じ値の項目に drop を指定しても変更は出ない', () => {
    const same = work({ id: 2, title: 'A' });
    const r = resolveMergeUpdate(work({ id: 1, title: 'A' }), same, { title: 'drop' });
    expect(r.scalars.title).toBeUndefined();
  });
});
