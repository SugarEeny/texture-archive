import { describe, expect, it } from 'vitest';
import { canonicalTags } from './canonicalTags';

describe('canonicalTags', () => {
  it('別名は本来の名前に置き換える', () => {
    expect(canonicalTags([{ name: '幻想', tagIds: [10], tagTitles: ['ファンタジー'] }])).toEqual([
      { name: 'ファンタジー', tagIds: [10] }
    ]);
  });

  it('別名どうし・別名と本来の名前が同じタグを指すなら、最初の位置に 1 つだけ残す', () => {
    expect(
      canonicalTags([
        { name: '幻想', tagIds: [10], tagTitles: ['ファンタジー'] },
        { name: '冒険', tagIds: [11], tagTitles: ['冒険'] },
        { name: 'ファンタジー', tagIds: [10], tagTitles: ['ファンタジー'] },
        { name: 'ふぁんたじー', tagIds: [10], tagTitles: ['ファンタジー'] }
      ])
    ).toEqual([
      { name: 'ファンタジー', tagIds: [10] },
      { name: '冒険', tagIds: [11] }
    ]);
  });

  it('分割した別名は指す先を全部出し、単独で届いた同じタグとは重ねない', () => {
    expect(
      canonicalTags([
        { name: '佐藤太郎(制服)', tagIds: [1, 2], tagTitles: ['佐藤太郎', '制服'] },
        { name: '制服', tagIds: [2], tagTitles: ['制服'] }
      ])
    ).toEqual([
      { name: '佐藤太郎', tagIds: [1] },
      { name: '制服', tagIds: [2] }
    ]);
  });

  it('同じ名前でも別のタグ（親が違う）なら両方残す', () => {
    expect(canonicalTags([{ name: '旧名', tagIds: [1, 2], tagTitles: ['制服', '制服'] }])).toEqual([
      { name: '制服', tagIds: [1] },
      { name: '制服', tagIds: [2] }
    ]);
  });

  it('未登録は届いた表記のまま残し、合成の違いだけの重複は 1 つにする', () => {
    const nfc = 'バラード';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    expect(
      canonicalTags([
        { name: nfc, tagIds: [], tagTitles: [] },
        { name: nfd, tagIds: [], tagTitles: [] }
      ])
    ).toEqual([{ name: nfc, tagIds: [] }]);
  });
});
