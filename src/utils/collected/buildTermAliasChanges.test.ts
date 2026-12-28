import { describe, expect, it } from 'vitest';
import {
  buildTermAliasChange,
  normalizeSourceTerm,
  toTermRememberItems
} from './buildTermAliasChanges';

describe('buildTermAliasChange', () => {
  it('選んでいなければ null', () => {
    expect(buildTermAliasChange('workFormat', 'コミック', null, null)).toBeNull();
  });

  it('対応表どおり（選んだ id が resolved と同じ）なら null', () => {
    expect(buildTermAliasChange('workFormat', 'コミック', 'manga', 'manga')).toBeNull();
  });

  it('対応表に無い（resolved が null）ものを選べば新規（from null）', () => {
    expect(buildTermAliasChange('workFormat', 'コミック', null, 'manga')).toEqual({
      kind: 'workFormat',
      sourceTerm: 'コミック',
      from: null,
      to: 'manga'
    });
  });

  it('対応表と違う値を選べば変更（from に既知の id）', () => {
    expect(buildTermAliasChange('ageRating', '全年齢', 'r18', 'all')).toEqual({
      kind: 'ageRating',
      sourceTerm: '全年齢',
      from: 'r18',
      to: 'all'
    });
  });

  it('空の表記は出さない', () => {
    expect(buildTermAliasChange('workFormat', '   ', null, 'manga')).toBeNull();
  });

  it('送る表記は trim + NFC 済み', () => {
    const nfd = 'ボイス・ASMR'.normalize('NFD');
    const change = buildTermAliasChange('workFormat', ` ${nfd} `, null, 'voice');
    expect(change?.sourceTerm).toBe('ボイス・ASMR'.normalize('NFC'));
  });
});

describe('normalizeSourceTerm', () => {
  it('trim + NFC のみで、大小は畳まない', () => {
    expect(normalizeSourceTerm('  R18  ')).toBe('R18');
    expect(normalizeSourceTerm('r18')).toBe('r18');
  });
});

describe('toTermRememberItems', () => {
  it('remember の items 形（platformId / kind / sourceTerm / targetId）へ写す', () => {
    const items = toTermRememberItems(
      [
        { kind: 'workFormat', sourceTerm: 'コミック', from: null, to: 'manga' },
        { kind: 'ageRating', sourceTerm: '全年齢', from: 'r18', to: 'all' }
      ],
      3
    );
    expect(items).toEqual([
      { platformId: 3, kind: 'workFormat', sourceTerm: 'コミック', targetId: 'manga' },
      { platformId: 3, kind: 'ageRating', sourceTerm: '全年齢', targetId: 'all' }
    ]);
  });
});
