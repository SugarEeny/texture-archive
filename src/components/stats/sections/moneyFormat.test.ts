import { describe, it, expect } from 'vitest';
import {
  formatDiscountRate,
  formatMonthAxis,
  formatMonthLabel,
  formatMonthlyRate,
  formatYearAxis,
  formatYearLabel,
  formatYen,
  formatYenPerHour
} from './moneyFormat';

describe('formatYen', () => {
  it('¥ + 桁区切りで出す', () => {
    expect(formatYen(12345)).toBe('¥12,345');
  });

  it('0 は ¥0（未設定扱いにしない）', () => {
    // 統計は「0 円だった」を意味のある値として出すので空欄にしない
    expect(formatYen(0)).toBe('¥0');
  });

  it('小数は丸める', () => {
    expect(formatYen(1980.4)).toBe('¥1,980');
  });

  it('負値（値上がりで買った分）は符号を前に出す', () => {
    expect(formatYen(-1200)).toBe('-¥1,200');
  });

  it('数値でない入力は ¥0 に落とす', () => {
    expect(formatYen(Number.NaN)).toBe('¥0');
    expect(formatYen(Number.POSITIVE_INFINITY)).toBe('¥0');
  });
});

describe('formatYenPerHour', () => {
  it('時間単価は /時 を付ける', () => {
    expect(formatYenPerHour(1234)).toBe('¥1,234/時');
  });

  it('視聴 0 で単価が出せない場合はダッシュ', () => {
    // 0 除算の結果をそのまま ¥0/時 と出すと「安く済んだ」に見えてしまう
    expect(formatYenPerHour(Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatYenPerHour(Number.NaN)).toBe('—');
  });

  it('負の単価はダッシュ', () => {
    expect(formatYenPerHour(-10)).toBe('—');
  });
});

describe('formatDiscountRate', () => {
  it('0〜1 の加重平均を百分率にする（自前で平均を取り直さない）', () => {
    expect(formatDiscountRate(0.325)).toBe('32.5%');
  });

  it('0 は 0.0%', () => {
    expect(formatDiscountRate(0)).toBe('0.0%');
  });

  it('数値でない入力は 0.0%', () => {
    expect(formatDiscountRate(Number.NaN)).toBe('0.0%');
  });
});

describe('月キーの表示', () => {
  it('軸は年を 2 桁に詰める', () => {
    expect(formatMonthAxis('2026-08')).toBe('26/08');
  });

  it('ツールチップは日本語の年月', () => {
    expect(formatMonthLabel('2026-08')).toBe('2026年8月');
  });

  it('読めないキーはそのまま返す', () => {
    expect(formatMonthAxis('bogus')).toBe('bogus');
    expect(formatMonthLabel('bogus')).toBe('bogus');
  });
});

describe('年キーの表示', () => {
  it('軸は年をそのまま出す（月軸と違い 4 桁でも並びきる）', () => {
    expect(formatYearAxis('2026')).toBe('2026');
  });

  it('ツールチップは日本語の年', () => {
    expect(formatYearLabel('2026')).toBe('2026年');
  });

  it('読めないキーはそのまま返す', () => {
    // 月キーを渡してしまった場合に「2026-08年」のような嘘を作らない
    expect(formatYearAxis('2026-08')).toBe('2026-08');
    expect(formatYearLabel('2026-08')).toBe('2026-08');
  });
});

describe('formatMonthlyRate', () => {
  it('月あたりの固定費として /月 を付ける', () => {
    expect(formatMonthlyRate(2980)).toBe('¥2,980/月');
  });

  it('0 は ¥0/月（ダッシュにしない）', () => {
    // 円/時間と違って割り算をしないので、0 は「出せなかった」ではなく「本当に 0 円」
    expect(formatMonthlyRate(0)).toBe('¥0/月');
  });

  it('年額契約を 1/12 に均した端数は丸める', () => {
    expect(formatMonthlyRate(12000 / 12 + 0.4)).toBe('¥1,000/月');
  });

  it('金額を解決できない入力はダッシュ', () => {
    expect(formatMonthlyRate(Number.NaN)).toBe('—');
    expect(formatMonthlyRate(-1)).toBe('—');
  });
});
