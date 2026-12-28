import { describe, it, expect } from 'vitest';
import { formatPeopleSubline } from './peopleSubline';

describe('formatPeopleSubline', () => {
  it('区別用テキスト・件数・別名を「・」でつなぐ', () => {
    expect(
      formatPeopleSubline({
        distinguishingText: '漫画家',
        totalCount: 42,
        aliases: ['宮子', 'Miyako']
      })
    ).toBe('漫画家・作品42件・別名 宮子 / Miyako');
  });

  it('区別用テキストが無ければ件数から始める', () => {
    expect(formatPeopleSubline({ distinguishingText: null, totalCount: 3 })).toBe('作品3件');
  });

  it('空白だけの区別用テキストは無いものとして扱う', () => {
    expect(formatPeopleSubline({ distinguishingText: '  ', totalCount: 3 })).toBe('作品3件');
  });

  it('別名が 0 件なら別名の項目ごと出さない', () => {
    expect(formatPeopleSubline({ distinguishingText: '作家', totalCount: 0, aliases: [] })).toBe(
      '作家・作品0件'
    );
  });

  it('別名が 1 件なら区切りの「 / 」は付かない', () => {
    expect(formatPeopleSubline({ totalCount: 5, aliases: ['旧名'] })).toBe('作品5件・別名 旧名');
  });
});
