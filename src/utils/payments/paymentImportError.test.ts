import { describe, expect, it } from 'vitest';
import { ApiError } from '../../services/apiFetch';
import { classifyPaymentImportError } from './paymentImportError';

describe('classifyPaymentImportError', () => {
  it.each([
    [
      '409 + conflictId は重なり',
      new ApiError(409, '期間が重なっています', { conflictId: 7 }),
      'overlap'
    ],
    ['409 で detail 無しは案が古い', new ApiError(409, '案が古くなっています'), 'stale'],
    ['409 で conflictId 以外の detail も案が古い', new ApiError(409, 'x', { other: 1 }), 'stale'],
    [
      '409 で conflictId が数値でなければ案が古い',
      new ApiError(409, 'x', { conflictId: 'a' }),
      'stale'
    ],
    ['400 は入力の誤り', new ApiError(400, '入力が不正です'), 'invalid'],
    ['404 は見つからない', new ApiError(404, '決済が見つかりません'), 'notFound'],
    ['500 はその他', new ApiError(500, 'サーバーエラー'), 'other'],
    ['ApiError 以外はその他', new Error('network'), 'other'],
    ['Error でも無い値はその他', 'boom', 'other']
  ] as const)('%s', (_name, err, kind) => {
    expect(classifyPaymentImportError(err).kind).toBe(kind);
  });

  it('重なりは conflictId とサーバーの文言を返す', () => {
    expect(
      classifyPaymentImportError(
        new ApiError(409, '同じ対象の契約と期間が重なります', { conflictId: 7 })
      )
    ).toEqual({ kind: 'overlap', conflictId: 7, message: '同じ対象の契約と期間が重なります' });
  });

  it('文言はサーバーの message をそのまま使い、ApiError でなければ汎用文言', () => {
    expect(classifyPaymentImportError(new ApiError(400, '金額が不正です'))).toMatchObject({
      message: '金額が不正です'
    });
    expect(classifyPaymentImportError(new Error('x'))).toMatchObject({
      kind: 'other',
      message: '決済の取り込みに失敗しました'
    });
  });
});
