import { describe, it, expect } from 'vitest';
import * as storageUsage from '../../utils/storageUsage';
import {
  formatCount,
  formatDuration,
  formatPercent,
  formatPercentValue,
  toPercent
} from './statsFormat';

describe('formatDuration', () => {
  // 「分だけの巨大な数字」を出さないことがこの関数の存在理由。
  // 4日ぶんを 6000分 と出す実装を弾く回帰テスト
  it('1日以上は日と時間で表す', () => {
    const ms = 4 * 86_400_000 + 4 * 3_600_000;
    expect(formatDuration(ms)).toBe('4日4時間');
  });

  it('端数の時間が無ければ日だけにする', () => {
    expect(formatDuration(2 * 86_400_000)).toBe('2日');
  });

  it('1日未満は時間と分で表す', () => {
    expect(formatDuration(12 * 3_600_000 + 30 * 60_000)).toBe('12時間30分');
  });

  it('端数の分が無ければ時間だけにする', () => {
    expect(formatDuration(3 * 3_600_000)).toBe('3時間');
  });

  // 1時間未満で秒まで出すと桁が揺れて読みにくいので分で丸める
  it('1時間未満は分だけにする', () => {
    expect(formatDuration(90_000)).toBe('1分');
    expect(formatDuration(59 * 60_000)).toBe('59分');
  });

  it('1分未満は秒で表す', () => {
    expect(formatDuration(45_000)).toBe('45秒');
    expect(formatDuration(999)).toBe('0秒');
  });

  it('単位は必ず2つまでにする', () => {
    // 4日4時間30分 と 3 段重ねない（タイルの1行に収まらなくなる）
    expect(formatDuration(4 * 86_400_000 + 4 * 3_600_000 + 30 * 60_000)).toBe('4日4時間');
  });

  it('負値や非数は 0 秒として扱う', () => {
    expect(formatDuration(-1)).toBe('0秒');
    expect(formatDuration(Number.NaN)).toBe('0秒');
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('0秒');
  });
});

describe('formatCount', () => {
  it('大きな数値を3桁区切りにする', () => {
    expect(formatCount(1_234_567)).toBe('1,234,567');
    expect(formatCount(999)).toBe('999');
  });

  it('小数は四捨五入して整数で出す', () => {
    expect(formatCount(1234.6)).toBe('1,235');
  });

  it('非数は 0 にする', () => {
    expect(formatCount(Number.NaN)).toBe('0');
  });
});

describe('formatPercentValue', () => {
  it('既定は整数へ丸める', () => {
    expect(formatPercentValue(12.345)).toBe('12%');
  });

  it('桁数を指定できる', () => {
    expect(formatPercentValue(12.345, 1)).toBe('12.3%');
  });

  it('非数は 0% にする', () => {
    expect(formatPercentValue(Number.NaN)).toBe('0%');
  });
});

describe('storageUsage からの再輸出', () => {
  // 割合計算は storage 側と 1 箇所で持つ（0 除算ガードを二重実装しない）
  it('toPercent / formatPercent は storageUsage の実体そのもの', () => {
    expect(toPercent).toBe(storageUsage.toPercent);
    expect(formatPercent).toBe(storageUsage.formatPercent);
  });
});
