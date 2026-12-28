import { describe, it, expect } from 'vitest';
import { buildRelationChanges, buildRelationDiffRows } from './relationDraftDiff';
import { toRelationDrafts, type RelationDraft } from './relationDrafts';
import { externalDto, ownedDto, work } from './relationDraftFixtures';

const initial = toRelationDrafts([ownedDto, externalDto]);
const edit = (index: number, value: Partial<RelationDraft['value']>) =>
  initial.map((draft, i) =>
    i === index
      ? { ...draft, value: { ...draft.value, ...value } as RelationDraft['value'] }
      : draft
  );
const added: RelationDraft = {
  key: 'new-1',
  id: null,
  value: { role: 'related', note: null, work: work(30, '番外編'), external: null }
};

describe('buildRelationChanges', () => {
  it('変えていなければ undefined（本文に載せない）', () => {
    expect(buildRelationChanges(initial, initial)).toBeUndefined();
    expect(buildRelationChanges([], [])).toBeUndefined();
  });

  it('追加は相手の指定つきの add になる（所持 / 未所持）', () => {
    const external: RelationDraft = {
      key: 'new-2',
      id: null,
      value: {
        role: 'sequel',
        note: '月額',
        work: null,
        external: { title: '第三話', url: 'https://example.com/3', host: 'example.com' }
      }
    };
    expect(buildRelationChanges([], [added, external])).toEqual({
      add: [
        { role: 'related', note: null, partnerContentId: 30 },
        {
          role: 'sequel',
          note: '月額',
          externalTitle: '第三話',
          externalUrl: 'https://example.com/3'
        }
      ]
    });
  });

  it('保存済みの行を消すと remove、変えた項目だけが update になる', () => {
    expect(buildRelationChanges(initial, [edit(1, { note: '新しいメモ' })[1]!])).toEqual({
      update: [{ id: 2, note: '新しいメモ' }],
      remove: [1]
    });
  });

  it('メモを消すと note: null を送る', () => {
    expect(buildRelationChanges(initial, edit(0, { note: null }))).toEqual({
      update: [{ id: 1, note: null }]
    });
  });

  it('未所持の題名と URL は変わった方だけを送る', () => {
    const items = edit(1, {
      work: null,
      external: { title: '第二話 改', url: externalDto.external!.url, host: 'example.com' }
    });
    expect(buildRelationChanges(initial, items)).toEqual({
      update: [{ id: 2, externalTitle: '第二話 改' }]
    });
  });

  it('未所持を登録済みの作品へ置き換えると partnerContentId の update になる', () => {
    const items = edit(1, { work: work(40, '第二話'), external: null });
    expect(buildRelationChanges(initial, items)).toEqual({
      update: [{ id: 2, partnerContentId: 40 }]
    });
  });
});

describe('buildRelationDiffRows', () => {
  it('追加 / 変更 / 解除を読める文にする', () => {
    const items = [added, edit(1, { work: work(40, '第二話（購入）'), external: null })[1]!];
    expect(buildRelationDiffRows(initial, items)).toEqual([
      { kind: 'added', text: '関連「番外編」' },
      { kind: 'updated', text: '続き「第二話」 → 続き「第二話（購入）」' },
      { kind: 'removed', text: '挿絵「挿絵集」' }
    ]);
  });

  it('メモだけの変更はその旨を添える', () => {
    expect(buildRelationDiffRows(initial, edit(0, { note: '別のメモ' }))).toEqual([
      { kind: 'updated', text: '挿絵「挿絵集」（メモを変更）' }
    ]);
  });
});
