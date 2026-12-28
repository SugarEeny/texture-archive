// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { AUDIO_UNIQUE_RATIO_MIN, DEGENERATE_MIN_BITS } from './duplicateConstants';
import {
  audioUniqueRatio,
  isDegenerateAudioTrack,
  isDegenerateImageHash,
  popcountHex
} from './fingerprintQuality';

describe('popcountHex', () => {
  it('全ビット 0 → 0', () => {
    expect(popcountHex('00')).toBe(0);
    expect(popcountHex('0000000000000000')).toBe(0);
  });

  it('全ビット 1 → 桁数 × 4', () => {
    expect(popcountHex('ff')).toBe(8);
    expect(popcountHex('ffffffffffffffff')).toBe(64);
  });

  it('部分的に立ったビットを数える', () => {
    expect(popcountHex('0f')).toBe(4); // 0b00001111
    expect(popcountHex('01')).toBe(1);
    expect(popcountHex('8000000000000000')).toBe(1); // MSB のみ
  });

  it('大文字小文字を区別しない', () => {
    expect(popcountHex('FF')).toBe(8);
    expect(popcountHex('AbCd')).toBe(popcountHex('abcd'));
  });
});

describe('isDegenerateImageHash', () => {
  it('真っ白／真っ黒なページは全ビット 0 か全ビット 1 に潰れる → 縮退', () => {
    // dHash は「隣接列の輝度差」なので、一様な面は差が出ずビットが立たない。
    // 実データ 234 枚中 4 枚がこれに該当した
    expect(isDegenerateImageHash('0000000000000000').degenerate).toBe(true);
    expect(isDegenerateImageHash('ffffffffffffffff').degenerate).toBe(true);
  });

  it('縮退の理由を添える（ログと画面表示に使う）', () => {
    expect(isDegenerateImageHash('0000000000000000').reason).toBeTruthy();
  });

  it('実データの通常のページは縮退しない', () => {
    // 実測で得た実画像のハッシュ（popcount 36 / 64）
    expect(isDegenerateImageHash('4f4f4e4d4decbcb4').degenerate).toBe(false);
  });

  it('立っているビットが極端に少ない／多いものは情報量が無い → 縮退', () => {
    expect(popcountHex('0000000000000003')).toBe(2);
    expect(isDegenerateImageHash('0000000000000003').degenerate).toBe(true);
    expect(popcountHex('fffffffffffffffc')).toBe(62);
    expect(isDegenerateImageHash('fffffffffffffffc').degenerate).toBe(true);
  });

  it('しきい値の境界（DEGENERATE_MIN_BITS / MAX_BITS ちょうどは縮退、その内側は正常）', () => {
    const atMin = 'f'.padStart(DEGENERATE_MIN_BITS / 4, '0').padEnd(16, '0');
    expect(popcountHex(atMin)).toBe(DEGENERATE_MIN_BITS);
    expect(isDegenerateImageHash(atMin).degenerate).toBe(true);

    const justOver = 'f0'.padEnd(16, '0').slice(0, 16);
    expect(popcountHex(justOver)).toBe(4);
    // ビットを 1 つ足すと正常側に入る
    const normal = 'f1'.padEnd(16, '0');
    expect(popcountHex(normal)).toBe(5);
    expect(isDegenerateImageHash(normal).degenerate).toBe(false);
  });
});

describe('audioUniqueRatio', () => {
  it('全部同じ値 → 語数分の 1', () => {
    expect(audioUniqueRatio([7, 7, 7, 7])).toBeCloseTo(0.25);
  });

  it('全部違う値 → 1', () => {
    expect(audioUniqueRatio([1, 2, 3, 4])).toBe(1);
  });

  it('空 → 0（指紋が取れなかった扱い）', () => {
    expect(audioUniqueRatio([])).toBe(0);
  });
});

describe('isDegenerateAudioTrack', () => {
  // fpcalc 1.6.1 の -length 120 -raw は 948 語を返す（実測）
  const WORDS = 948;
  const silence = (): number[] => new Array(WORDS).fill(627964279); // 実測: 無音は全語がこの値
  const tone = (): number[] => new Array(WORDS).fill(558758263); // 実測: 440Hz 正弦波
  const realTrack = (): number[] => {
    // 実測: 実データの楽曲は 948 語中 924 ユニーク (97.4%)
    const w = Array.from({ length: 924 }, (_, i) => i + 1000);
    while (w.length < WORDS) w.push(w[w.length - 924]);
    return w;
  };

  it('無音トラックは全語が同一値に潰れる → 縮退', () => {
    const v = isDegenerateAudioTrack(silence());
    expect(v.degenerate).toBe(true);
    expect(v.reason).toBeTruthy();
  });

  it('単調な正弦波も同様に潰れる → 縮退', () => {
    expect(isDegenerateAudioTrack(tone()).degenerate).toBe(true);
  });

  it('実データの楽曲（ユニーク率 97.4%）は縮退しない', () => {
    expect(audioUniqueRatio(realTrack())).toBeCloseTo(0.974, 2);
    expect(isDegenerateAudioTrack(realTrack()).degenerate).toBe(false);
  });

  it('指紋が空なら縮退扱い', () => {
    expect(isDegenerateAudioTrack([]).degenerate).toBe(true);
  });

  it('しきい値の境界（AUDIO_UNIQUE_RATIO_MIN 未満が縮退）', () => {
    const justUnder = Array.from({ length: 100 }, (_, i) => i % 19); // 19/100 = 0.19
    expect(audioUniqueRatio(justUnder)).toBeCloseTo(0.19);
    expect(isDegenerateAudioTrack(justUnder).degenerate).toBe(true);

    const atThreshold = Array.from({ length: 100 }, (_, i) => i % 20); // 20/100 = 0.20
    expect(audioUniqueRatio(atThreshold)).toBeCloseTo(AUDIO_UNIQUE_RATIO_MIN);
    expect(isDegenerateAudioTrack(atThreshold).degenerate).toBe(false);
  });
});
