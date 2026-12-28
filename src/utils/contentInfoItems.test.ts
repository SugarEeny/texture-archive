import { afterEach, describe, it, expect, vi } from 'vitest';
import { buildInfoItems, formatInfoDate, type InfoItemSource } from './contentInfoItems';

const price = (over: Record<string, unknown>) =>
  ({
    id: 'p1',
    priceType: 'paid',
    price: '1320',
    currency: 'JPY',
    baseAmount: null,
    baseCurrency: 'JPY',
    note: null,
    acquiredAt: '2024-08-14T00:00:00.000Z',
    acquiredTimeKnown: false,
    expiresAt: null,
    subscriptionPlanName: null,
    ...over
  }) as never;

function source(over: Partial<InfoItemSource> = {}): InfoItemSource {
  return {
    seriesTitle: 'ぼくらの惑星記録',
    seriesId: 7,
    platformName: 'DLsite',
    externalId: 'RJ01234567',
    url: 'https://example.com/RJ01234567',
    priceRecords: [],
    subscriptionPlanName: '',
    ...over
  } as InfoItemSource;
}

const labels = (s: InfoItemSource) => buildInfoItems(s).map((i) => i.label);

describe('buildInfoItems', () => {
  it('値の無い項目は落ちる', () => {
    expect(labels(source({ seriesTitle: '', seriesId: null, externalId: '', url: '' }))).toEqual([
      'プラットフォーム'
    ]);
  });

  it('シリーズはアプリ内リンクになる', () => {
    const item = buildInfoItems(source()).find((i) => i.label === 'シリーズ');
    expect(item?.to).toBe('/series/7');
  });

  it('シリーズ ID が無ければリンクにしない', () => {
    const item = buildInfoItems(source({ seriesId: null })).find((i) => i.label === 'シリーズ');
    expect(item?.to).toBeNull();
  });

  it('商品ページは外部リンクになる', () => {
    const item = buildInfoItems(source()).find((i) => i.label === '商品ページ');
    expect(item?.href).toBe('https://example.com/RJ01234567');
    expect(item?.to).toBeNull();
  });

  // 見出し側（チップ / タイトル下の1行 / 右上）が持つので、ここには入れない
  it('発売日・レーベル・巻数・種別・年齢区分・最終アクセスは入らない', () => {
    const got = labels(source());
    for (const label of ['発売日', 'レーベル', '巻数', '種別', '年齢区分', '最終アクセス']) {
      expect(got).not.toContain(label);
    }
  });

  describe('価格をセルへ畳む', () => {
    describe('購入日の時刻', () => {
      afterEach(() => vi.unstubAllEnvs());

      it('時刻ありなら端末の TZ で時刻まで出す', () => {
        vi.stubEnv('TZ', 'Asia/Tokyo');
        const items = buildInfoItems(
          source({
            priceRecords: [
              price({ acquiredAt: '2024-08-14T14:30:00.000Z', acquiredTimeKnown: true })
            ]
          })
        );
        expect(items.find((i) => i.label === '購入日')?.value).toBe('2024/08/14 23:30');
      });

      // 狭い 2 列のセル（375px で約 144px）にミリ秒まで入らないので、切り詰めずに折り返す
      it('購入日のセルは切り詰めずに折り返す', () => {
        const items = buildInfoItems(source({ priceRecords: [price({})] }));
        expect(items.find((i) => i.label === '購入日')?.wrap).toBe(true);
        expect(items.find((i) => i.label === '購入価格')?.wrap).toBe(false);
      });

      it('時刻不明なら日付だけ。西の端末でも同じ日付', () => {
        vi.stubEnv('TZ', 'America/Los_Angeles');
        const items = buildInfoItems(source({ priceRecords: [price({})] }));
        expect(items.find((i) => i.label === '購入日')?.value).toBe('2024/08/14');
      });
    });

    it('paid があれば購入日と購入価格が出る', () => {
      const items = buildInfoItems(source({ priceRecords: [price({})] }));
      expect(items.find((i) => i.label === '購入日')?.value).toBe('2024/08/14');
      expect(items.find((i) => i.label === '購入価格')?.value).toBe('¥1,320');
    });

    it('同じ日の list があれば定価が補足に付く', () => {
      const items = buildInfoItems(
        source({ priceRecords: [price({}), price({ id: 'p2', priceType: 'list', price: '1650' })] })
      );
      expect(items.find((i) => i.label === '購入価格')?.note).toBe('定価 ¥1,650');
    });

    // 別の日の定価は別の記録。対にすると値引き率が嘘になる
    it('取得日の違う list は定価として扱わない', () => {
      const items = buildInfoItems(
        source({
          priceRecords: [
            price({}),
            price({
              id: 'p2',
              priceType: 'list',
              price: '1650',
              acquiredAt: '2023-01-01T00:00:00.000Z'
            })
          ]
        })
      );
      expect(items.find((i) => i.label === '購入価格')?.note).toBeNull();
    });

    it('paid が無ければ購入日も購入価格も出ない', () => {
      const got = labels(source({ priceRecords: [price({ priceType: 'list' })] }));
      expect(got).not.toContain('購入日');
      expect(got).not.toContain('購入価格');
    });

    it('paid が複数あれば一番新しい取得日を採る', () => {
      const items = buildInfoItems(
        source({
          priceRecords: [
            price({ id: 'old', price: '990', acquiredAt: '2023-01-01T00:00:00.000Z' }),
            price({ id: 'new', price: '1320', acquiredAt: '2024-08-14T00:00:00.000Z' })
          ]
        })
      );
      expect(items.find((i) => i.label === '購入価格')?.value).toBe('¥1,320');
    });
  });

  it('サブスクリプションはプランのセルが増える', () => {
    expect(labels(source({ subscriptionPlanName: 'スタンダード' }))).toContain('プラン');
  });
});

describe('formatInfoDate', () => {
  it('null は null', () => {
    expect(formatInfoDate(null)).toBeNull();
  });

  it('壊れた日付は null（"Invalid Date" を画面に出さない）', () => {
    expect(formatInfoDate('ではない')).toBeNull();
  });

  it('YYYY/MM/DD へ整形する', () => {
    expect(formatInfoDate('2024-03-08T00:00:00.000Z')).toBe('2024/03/08');
  });
});
