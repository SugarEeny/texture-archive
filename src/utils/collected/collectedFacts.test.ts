import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CollectedItem, CollectedResolved } from '../../services/api/inboxApi';
import { makeCollectedResolved } from '../../test-utils/makeCollectedResolved';
import { buildCollectedFacts } from './collectedFacts';

function itemOf(payload: Partial<CollectedItem['payload']> = {}): CollectedItem {
  return makeCollectedResolved({
    collected: { payload: { creators: [], tagNames: [], ...payload } }
  }).collected;
}

// 既定は買い切りの採録（日付 = 発売日 / 代表者 = サークル）。種別ごとの呼び名の検算は下の
// 「日付欄の呼び名」「代表者の呼び名」で行う
const PLATFORM_TYPE = 'purchase';
const RELEASE_DATE_LABEL = '発売日';

describe('buildCollectedFacts', () => {
  describe('basic', () => {
    it('値が無い行は出さない', () => {
      const facts = buildCollectedFacts(itemOf(), null, PLATFORM_TYPE);
      expect(facts.basic).toEqual([]);
    });

    it('日付 / 作品形式 / 年齢区分は payload の表記のまま出す（日付のラベルは呼び出し側の指定）', () => {
      const facts = buildCollectedFacts(
        itemOf({ releaseDate: '2026-03-01', workFormat: 'ボイス・ASMR', ageRating: '全年齢' }),
        null,
        PLATFORM_TYPE
      );
      expect(facts.basic).toEqual([
        { label: RELEASE_DATE_LABEL, value: '2026/03/01' },
        { label: '作品形式', value: 'ボイス・ASMR' },
        { label: '年齢区分', value: '全年齢' }
      ]);
    });

    it('定価は 0 でも出す（「1,320 JPY」の形）', () => {
      const withPrice = buildCollectedFacts(
        itemOf({ price: 1320, currency: 'JPY' }),
        null,
        PLATFORM_TYPE
      );
      expect(withPrice.basic).toContainEqual({ label: '定価', value: '1,320 JPY' });

      const withZero = buildCollectedFacts(
        itemOf({ price: 0, currency: 'JPY' }),
        null,
        PLATFORM_TYPE
      );
      expect(withZero.basic).toContainEqual({ label: '定価', value: '0 JPY' });

      const withUsd = buildCollectedFacts(
        itemOf({ price: 3.5, currency: 'USD' }),
        null,
        PLATFORM_TYPE
      );
      expect(withUsd.basic).toContainEqual({ label: '定価', value: '3.50 USD' });
    });

    it('publisher があればパブリッシャーとして出す（primaryCreator があっても優先）', () => {
      const facts = buildCollectedFacts(
        itemOf({ publisher: 'サンプル出版', primaryCreator: 'サークルX' }),
        null,
        PLATFORM_TYPE
      );
      expect(facts.basic).toContainEqual({ label: 'パブリッシャー', value: 'サンプル出版' });
      expect(facts.basic).not.toContainEqual(expect.objectContaining({ label: 'サークル' }));
    });

    it('publisher が無ければ primaryCreator を作者として出す（購入ページでは購入の作者へ入る）', () => {
      const facts = buildCollectedFacts(
        itemOf({ primaryCreator: 'サークルX' }),
        null,
        PLATFORM_TYPE
      );
      expect(facts.basic).toContainEqual({ label: '作者', value: 'サークルX' });
    });
    it('記事本文があれば文字数を最後に出す（本文そのものは一覧・単品に載らない）', () => {
      const item = { ...itemOf({ publisher: 'サークルA' }), articleBodyLength: 12345 };
      const facts = buildCollectedFacts(item, null, PLATFORM_TYPE);
      expect(facts.basic).toEqual([
        { label: 'パブリッシャー', value: 'サークルA' },
        { label: '記事本文', value: '12,345 文字' }
      ]);
    });
  });

  describe('日付欄の呼び名', () => {
    // 表そのものの検算は releaseDateLabelOf の責務。ここでは種別がそのまま届くことを見る
    it('買い切りの採録では「発売日」になる', () => {
      const facts = buildCollectedFacts(itemOf({ releaseDate: '2026-03-01' }), null, 'purchase');
      expect(facts.basic).toEqual([{ label: '発売日', value: '2026/03/01' }]);
    });

    it('SNS の採録では「投稿日」になる', () => {
      const facts = buildCollectedFacts(
        itemOf({ releaseDate: '2026-03-01' }),
        null,
        'social_media'
      );
      expect(facts.basic).toEqual([{ label: '投稿日', value: '2026/03/01' }]);
    });
  });

  describe('世に出た日時', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('日時があれば端末の TZ で、値が持つ秒まで出す', () => {
      vi.stubEnv('TZ', 'Asia/Tokyo');
      const facts = buildCollectedFacts(
        itemOf({ releaseDate: '2023-10-17', releasedAt: '2023-10-17T14:52:41+00:00' }),
        null,
        'social_media'
      );
      expect(facts.basic).toEqual([{ label: '投稿日', value: '2023/10/17 23:52:41' }]);
    });

    it('日付が無く日時だけでも行を出す', () => {
      vi.stubEnv('TZ', 'Asia/Tokyo');
      const facts = buildCollectedFacts(
        itemOf({ releasedAt: '2023-10-17T23:52:41+09:00' }),
        null,
        'social_media'
      );
      expect(facts.basic).toEqual([{ label: '投稿日', value: '2023/10/17 23:52:41' }]);
    });

    it('日付だけなら西の端末でも同じ日付', () => {
      vi.stubEnv('TZ', 'America/Los_Angeles');
      const facts = buildCollectedFacts(itemOf({ releaseDate: '2026-03-01' }), null, 'purchase');
      expect(facts.basic).toEqual([{ label: '発売日', value: '2026/03/01' }]);
    });
  });

  describe('代表者の呼び名', () => {
    // サークルは publisher が来たときだけ。代表者は買い切りでも作者として取り込む
    // （サークルが無い採録の代表者は購入の作者へ入る）
    it('買い切りの採録でも代表者は「作者」', () => {
      const facts = buildCollectedFacts(itemOf({ primaryCreator: 'X' }), null, 'purchase');
      expect(facts.basic).toEqual([{ label: '作者', value: 'X' }]);
    });

    it('SNS・定期購読・種別不明の採録では「作者」', () => {
      for (const type of ['social_media', 'subscription', 'purchase', null]) {
        const facts = buildCollectedFacts(itemOf({ primaryCreator: 'X' }), null, type);
        expect(facts.basic).toEqual([{ label: '作者', value: 'X' }]);
      }
    });
  });

  describe('purchase', () => {
    it('resolved が無い間（読み込み中）は null', () => {
      const facts = buildCollectedFacts(itemOf(), null, PLATFORM_TYPE);
      expect(facts.purchase).toBeNull();
    });

    it('resolved があって purchase が無ければ none', () => {
      const resolved: CollectedResolved = makeCollectedResolved({ purchase: null });
      const facts = buildCollectedFacts(resolved.collected, resolved, PLATFORM_TYPE);
      expect(facts.purchase).toBe('none');
    });

    it('purchase があれば日付・金額・取り込み済みかを整形して返す', () => {
      const purchasedAt = new Date(2026, 8, 5, 22, 44); // ローカル 2026-09-05 22:44
      const resolved: CollectedResolved = makeCollectedResolved({
        purchase: {
          purchasedAt: purchasedAt.toISOString(),
          price: 1188,
          currency: 'JPY',
          linked: true
        }
      });
      const facts = buildCollectedFacts(resolved.collected, resolved, PLATFORM_TYPE);
      expect(facts.purchase).toEqual({
        purchasedAt: '2026/09/05 22:44',
        amount: '1,188 JPY',
        linked: true
      });
    });

    // 時刻を出さないサイトの購入日。無い時刻（09:00 など）を出さない
    it('購入日が日付だけなら日付だけを出す', () => {
      const resolved: CollectedResolved = makeCollectedResolved({
        purchase: { purchasedAt: '2026-09-05', price: 1188, currency: 'JPY', linked: false }
      });
      const facts = buildCollectedFacts(resolved.collected, resolved, PLATFORM_TYPE);
      expect(facts.purchase).toMatchObject({ purchasedAt: '2026/09/05' });
    });
  });

  it('credits は creators を sourceRole のまま出す（resolved の roleId は使わない）', () => {
    const item = itemOf({
      creators: [
        { name: '作者A', sourceRole: 'イラスト' },
        { name: '作者B', sourceRole: 'シナリオ' }
      ]
    });
    const facts = buildCollectedFacts(item, null, PLATFORM_TYPE);
    expect(facts.credits).toEqual([
      { name: '作者A', role: 'イラスト' },
      { name: '作者B', role: 'シナリオ' }
    ]);
  });

  it('tags は resolved が無い間（読み込み中・取得失敗）、届いた表記のまま出す', () => {
    const item = itemOf({ tagNames: ['幻想', 'コメディ'] });
    const facts = buildCollectedFacts(item, null, PLATFORM_TYPE);
    expect(facts.tags).toEqual(['幻想', 'コメディ']);
  });

  it('tags は resolved があれば本来の名前で 1 つずつ出す（未登録は届いた表記のまま）', () => {
    const item = itemOf({ tagNames: ['幻想', 'ファンタジー', '旧名', '新しいタグ'] });
    const resolved = makeCollectedResolved({
      resolved: {
        tags: [
          { name: '幻想', tagIds: [10], tagTitles: ['ファンタジー'] },
          { name: 'ファンタジー', tagIds: [10], tagTitles: ['ファンタジー'] },
          // 親が違う同名のタグ。名前だけの表示では見分けられないので 1 つにする
          { name: '旧名', tagIds: [1, 2], tagTitles: ['制服', '制服'] },
          { name: '新しいタグ', tagIds: [], tagTitles: [] }
        ]
      }
    });
    const facts = buildCollectedFacts(item, resolved, PLATFORM_TYPE);
    expect(facts.tags).toEqual(['ファンタジー', '制服', '新しいタグ']);
  });

  it('extras は payload.extra を key: value で並べ、配列は ", " で結合する', () => {
    const item = itemOf({
      extra: { シリーズ: 'サンプルシリーズ', 関連作品: ['作品1', '作品2'] }
    });
    const facts = buildCollectedFacts(item, null, PLATFORM_TYPE);
    expect(facts.extras).toEqual([
      { label: 'シリーズ', value: 'サンプルシリーズ' },
      { label: '関連作品', value: '作品1, 作品2' }
    ]);
  });

  it('extra が無ければ空配列', () => {
    const facts = buildCollectedFacts(itemOf(), null, PLATFORM_TYPE);
    expect(facts.extras).toEqual([]);
  });

  it('footer は「採録 … · 受信 … · モジュール vN」の形', () => {
    const collectedAt = new Date(2026, 8, 5, 22, 44); // ローカル 2026-09-05 22:44
    const receivedAt = new Date(2026, 8, 5, 22, 45); // ローカル 2026-09-05 22:45
    const item = makeCollectedResolved({
      collected: {
        payload: { creators: [], tagNames: [] },
        collectedAt: collectedAt.toISOString(),
        receivedAt: receivedAt.toISOString(),
        moduleVersion: 3
      }
    }).collected;
    const facts = buildCollectedFacts(item, null, PLATFORM_TYPE);
    expect(facts.footer).toBe('採録 2026/09/05 22:44 · 受信 2026/09/05 22:45 · モジュール v3');
  });
});
