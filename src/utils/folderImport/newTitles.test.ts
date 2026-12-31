import { describe, it, expect } from 'vitest';
import { makeImportItem } from '../../test-utils/folderImportFixtures';
import { defaultNewTitle, editedTitleRows, withEditedTitle } from './newTitles';

const item = makeImportItem({ id: 1, name: 'a.zip', parsedTitle: '夏の庭' });

describe('題名の編集', () => {
  it('直していなければ、読んだ題名 → ID → 名前の順で決まる', () => {
    expect(defaultNewTitle(item)).toBe('夏の庭');
    expect(defaultNewTitle(makeImportItem({ externalId: '98765702' }))).toBe('98765702');
    expect(defaultNewTitle(makeImportItem({ name: 'b' }))).toBe('b');
  });

  it('元に戻したものと空にしたものは送らない（仮の題名のまま）', () => {
    const edited = withEditedTitle(new Map(), item, ' 夏の庭 2024 ');
    expect(editedTitleRows(edited)).toEqual([{ id: 1, title: '夏の庭 2024' }]);
    expect(editedTitleRows(withEditedTitle(edited, item, '夏の庭'))).toEqual([]);
    expect(editedTitleRows(withEditedTitle(edited, item, ' '))).toEqual([]);
  });
});
