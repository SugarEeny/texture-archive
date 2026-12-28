import { afterEach, describe, it, expect, vi } from 'vitest';
import { buildPriceRecordRow, buildPriceRecordDeleteMessage } from './priceRecordRows';
import { createMockPriceRecord } from '../test-utils/mockContentDetail';

describe('buildPriceRecordRow', () => {
  it('paid は「購入」', () => {
    expect(buildPriceRecordRow(createMockPriceRecord({ priceType: 'paid' })).typeLabel).toBe(
      '購入'
    );
  });

  it('list は「定価」', () => {
    expect(buildPriceRecordRow(createMockPriceRecord({ priceType: 'list' })).typeLabel).toBe(
      '定価'
    );
  });

  it('金額を整形する', () => {
    expect(
      buildPriceRecordRow(createMockPriceRecord({ price: '1320', currency: 'JPY' })).amount
    ).toBe('¥1,320');
  });

  it('price が null なら金額は —', () => {
    expect(buildPriceRecordRow(createMockPriceRecord({ price: null })).amount).toBe('—');
  });

  it('取得日を YYYY/MM/DD にする', () => {
    expect(
      buildPriceRecordRow(createMockPriceRecord({ acquiredAt: '2024-08-14T00:00:00.000Z' }))
        .acquiredAt
    ).toBe('2024/08/14');
  });

  describe('取得日の時刻', () => {
    afterEach(() => vi.unstubAllEnvs());

    it('時刻ありなら端末の TZ で、値が持つ桁まで出す', () => {
      vi.stubEnv('TZ', 'Asia/Tokyo');
      const row = buildPriceRecordRow(
        createMockPriceRecord({ acquiredAt: '2024-08-14T14:30:15.000Z', acquiredTimeKnown: true })
      );
      expect(row.acquiredAt).toBe('2024/08/14 23:30:15');
    });

    // 時刻不明は暦の日付（UTC 0 時）。端末の TZ で読むと西の端末で前日になる
    it('時刻不明なら日付だけ。西の端末でも同じ日付', () => {
      vi.stubEnv('TZ', 'America/Los_Angeles');
      const row = buildPriceRecordRow(
        createMockPriceRecord({ acquiredAt: '2024-08-14T00:00:00.000Z', acquiredTimeKnown: false })
      );
      expect(row.acquiredAt).toBe('2024/08/14');
    });
  });

  it('collected が無ければ由来は「手入力」', () => {
    expect(buildPriceRecordRow(createMockPriceRecord({ collected: null })).origin).toBe('手入力');
  });

  it('collected があれば由来は「採録から取り込み」', () => {
    expect(
      buildPriceRecordRow(createMockPriceRecord({ collected: { id: 1, title: '採録タイトル' } }))
        .origin
    ).toBe('採録から取り込み');
  });
});

describe('buildPriceRecordDeleteMessage', () => {
  it('見出しは固定文言', () => {
    expect(buildPriceRecordDeleteMessage(createMockPriceRecord()).heading).toBe(
      '価格記録を削除しますか？'
    );
  });

  it('本文に種別・金額・取得日を並べる', () => {
    const message = buildPriceRecordDeleteMessage(
      createMockPriceRecord({
        priceType: 'paid',
        price: '1320',
        currency: 'JPY',
        acquiredAt: '2024-08-14T00:00:00.000Z'
      })
    );
    expect(message.body).toEqual(['購入 ¥1,320 · 2024/08/14 の記録を削除します。']);
  });

  it('手入力の記録は警告が2行（集計されなくなる・元に戻せない）', () => {
    const message = buildPriceRecordDeleteMessage(createMockPriceRecord({ collected: null }));
    expect(message.warning).toEqual([
      'この作品の支出として集計されなくなります。',
      'この操作は元に戻せません。'
    ]);
  });

  it('採録由来の記録は警告の先頭に題名入りの1行が増える（3行）', () => {
    const message = buildPriceRecordDeleteMessage(
      createMockPriceRecord({ collected: { id: 9, title: 'RJ01234567' } })
    );
    expect(message.warning).toEqual([
      '採録「RJ01234567」の「取り込み済み」の印が外れ、未取り込みに戻ります（取り込み直せます）。',
      'この作品の支出として集計されなくなります。',
      'この操作は元に戻せません。'
    ]);
  });

  it('金額を持たない記録でも警告は変わらず出る（null にならない）', () => {
    const message = buildPriceRecordDeleteMessage(createMockPriceRecord({ price: null }));
    expect(message.warning.length).toBeGreaterThan(0);
    expect(message.body).toEqual(['購入 — · 2024/08/14 の記録を削除します。']);
  });
});
