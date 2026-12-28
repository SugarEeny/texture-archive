import { describe, expect, it } from 'vitest';
import {
  extractVolume,
  stripPromoBrackets,
  titleInfo,
  titleKey,
  volumesConflict
} from './titleCompare';

describe('stripPromoBrackets / titleKey', () => {
  it('前後の【】を落として同じ key になる', () => {
    expect(titleKey('【50%OFF】魔女の旅【新作】')).toBe(titleKey('魔女の旅'));
  });
  it('題名自体が【】の作品は落とさない', () => {
    expect(stripPromoBrackets('【推しの子】 1巻')).toBe('【推しの子】 1巻');
  });
  it('中ほどの【】は残る', () => {
    expect(stripPromoBrackets('魔女【特別版】の旅')).toBe('魔女【特別版】の旅');
  });
  it('全角英数と半角英数が同じ key', () => {
    expect(titleKey('ＡＢＣ物語')).toBe(titleKey('ABC物語'));
  });
  it('カタカナとひらがなが同じ key', () => {
    expect(titleKey('まじょのたび')).toBe(titleKey('マジョノタビ'));
  });
  it('巻数違いは key が違う', () => {
    expect(titleKey('作品 vol.1')).not.toBe(titleKey('作品 vol.2'));
  });
  it('総集編の有無で key が違う', () => {
    expect(titleKey('作品 総集編')).not.toBe(titleKey('作品'));
  });
});

describe('extractVolume', () => {
  it.each([
    ['作品 vol.1', '1'],
    ['作品 Vol.01', '1'],
    ['作品 第1巻', '1'],
    ['作品 #1', '1'],
    ['作品 (1)', '1'],
    ['作品 上巻', '上'],
    ['作品 下', '下'],
    ['作品 3', '3'],
    ['作品 vol.2 vol.3', '2,3'],
    ['作品', null]
  ])('%s -> %s', (raw, expected) => {
    expect(extractVolume(raw)).toBe(expected);
  });
});

describe('volumesConflict', () => {
  it('値が違えば true', () => {
    expect(volumesConflict(extractVolume('作品 vol.1'), extractVolume('作品 vol.2'))).toBe(true);
  });
  it('片方 null は conflict にならない', () => {
    expect(volumesConflict(extractVolume('作品'), extractVolume('作品 vol.1'))).toBe(false);
  });
  it('同じ値は false', () => {
    expect(volumesConflict('1', '1')).toBe(false);
  });
});

describe('titleInfo', () => {
  it('key / stem / volume を返す', () => {
    const info = titleInfo('【SALE】魔女の旅 vol.2');
    expect(info.key).toBe(titleKey('魔女の旅 vol.2'));
    expect(info.stem).toBe('魔女の旅'.normalize('NFC'));
    expect(info.volume).toBe('2');
  });
});
