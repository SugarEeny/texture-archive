import { describe, expect, it } from 'vitest';
import { buildTagMatchIndex, findSimilarTags } from './similarTags';

const tag = (id: number, name: string, aliases: string[] = [], usageCount = 0) => ({
  id,
  name,
  aliases,
  usageCount
});
const similar = (tags: ReturnType<typeof tag>[], name: string) =>
  findSimilarTags(buildTagMatchIndex(tags), name).map((t) => [t.name, t.exact]);

describe('findSimilarTags', () => {
  it('かな・全角半角・大文字小文字・空白だけの違いは、同じ読みとして先頭に出す', () => {
    const tags = [tag(1, 'ねこみみメイド'), tag(2, 'ネコミミ'), tag(3, 'VTuber')];
    expect(similar(tags, 'ねこみみ')).toEqual([
      ['ネコミミ', true],
      ['ねこみみメイド', false]
    ]);
    expect(similar(tags, 'ｖ tuber')).toEqual([['VTuber', true]]);
  });

  it('別名で一致したときも、本名のタグを出す', () => {
    expect(similar([tag(1, '眼鏡', ['メガネ'])], 'めがね')).toEqual([['眼鏡', true]]);
  });

  it('どちらかがどちらかを含むタグを、長さの近い順（同じなら多く使われている順）に 3 件まで出す', () => {
    const tags = [
      tag(1, '学園ファンタジー'),
      tag(2, '学園もの', [], 1),
      tag(3, '学園祭り', [], 9),
      tag(4, '学園祭'),
      tag(5, '日常')
    ];
    expect(similar(tags, '学園')).toEqual([
      ['学園祭', false],
      ['学園祭り', false],
      ['学園もの', false]
    ]);
    expect(similar([tag(1, '学園')], '学園ラブコメ')).toEqual([['学園', false]]);
  });

  it('1 文字だけの重なりは、似ているとみなさない', () => {
    expect(similar([tag(1, 'A'), tag(2, '猫')], 'A猫カフェ')).toEqual([]);
  });
});
