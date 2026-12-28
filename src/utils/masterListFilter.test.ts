import { describe, it, expect } from 'vitest';
import { matchesMasterSearch } from './masterListFilter';

describe('matchesMasterSearch', () => {
  it('空の検索語なら常に当たる', () => {
    expect(matchesMasterSearch({ name: '山田太郎', aliases: [] }, '')).toBe(true);
  });

  it('名前の部分一致で当たる（大小は畳む）', () => {
    expect(matchesMasterSearch({ name: 'Taro Yamada', aliases: [] }, 'yamada')).toBe(true);
  });

  it('名前に当たらなくても別名の部分一致で当たる', () => {
    expect(matchesMasterSearch({ name: '山田太郎', aliases: ['Taro Yamada'] }, 'taro')).toBe(true);
  });

  it('ひらがなの検索語でカタカナの名前・別名に当たる', () => {
    expect(matchesMasterSearch({ name: 'ヤマダ', aliases: [] }, 'やまだ')).toBe(true);
    expect(matchesMasterSearch({ name: '山田', aliases: ['タロウ'] }, 'たろう')).toBe(true);
  });

  it('名前にも別名にも当たらなければ外れる', () => {
    expect(matchesMasterSearch({ name: '山田太郎', aliases: ['やまだ'] }, '鈴木')).toBe(false);
  });

  it('読みにかなを区別せず当たる', () => {
    expect(matchesMasterSearch({ name: '甲出版', aliases: [], nameReading: 'カナ' }, 'かな')).toBe(
      true
    );
  });

  it('読みが null なら無視して名前・別名だけで判定する', () => {
    expect(matchesMasterSearch({ name: '甲出版', aliases: [], nameReading: null }, 'かな')).toBe(
      false
    );
    expect(matchesMasterSearch({ name: '甲出版', aliases: [], nameReading: null }, '甲')).toBe(
      true
    );
  });
});
